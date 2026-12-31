import type { FacetHost, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { type Context, contribute, until } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { type CommitObservation, type Harness, InboxDoc, LiveDoc, WorkerBusy } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { automationPlugin } from "./plugin.ts";
import { IDLE_REQUEST_PREFIX, type IdleEvidence } from "./workflow.ts";

/** A short lease keeps continuous observation alive between server checks, not after the last idle workflow stops. */
export const IDLE_LEASE_MS = 120_000;

export function observeIdle(host: FacetHost<PiRoamPrincipal>) {
	const unavailable: IdleEvidence = { busy: true, idleFor: 0, mainInput: 0 };
	let read: ((ctx: Context) => Promise<IdleEvidence>) | undefined;
	contribute(host, automationPlugin.id("idle-observer"), (self) => {
		const open = self.registry(SessionHarness);
		const settings = self.registry(SessionSettings);
		const busy = self.writable(0);
		self.contribute(WorkerBusy, busy);
		let harness: Harness | undefined;
		let observation: CommitObservation | undefined;
		let timer: ReturnType<typeof setTimeout> | undefined;
		let lastActivity = performance.now();
		let mainInput = 0;
		const close = () => {
			observation?.detach();
			observation = undefined;
			harness = undefined;
			clearTimeout(timer);
			busy.set(0);
		};
		self.onLive(async (ctx) => {
			if (ctx.abortSignal?.aborted) return;
			await new Promise<void>((resolve) =>
				ctx.abortSignal?.addEventListener(
					"abort",
					() => {
						close();
						resolve();
					},
					{ once: true },
				),
			);
		});
		read = async (ctx: Context) => {
			const current = await until(open, (value) => value !== undefined, ctx);
			if (current === undefined || current.closing) return unavailable;
			if (harness !== current.durable || observation === undefined) {
				close();
				harness = current.durable;
				lastActivity = performance.now();
				observation = harness.observeCommits({
					advance: ({ changes }) => {
						// Check each submission even if another change in this commit already marked the session busy.
						const target = settings.value;
						const main =
							target?.known && !target.ended && target.main !== null ? conversationId(target.main) : undefined;
						for (const change of changes) {
							if (change.type !== "submission" || change.value.type === "write") continue;
							lastActivity = performance.now();
							if (
								change.value.conversationId === main &&
								!change.value.requestId?.startsWith(IDLE_REQUEST_PREFIX)
							)
								mainInput = Math.max(mainInput, change.value.id);
						}
						if (
							changes.some((change) => {
								if (change.type === "task") return change.value.state.status !== "sleeping";
								if (change.type !== "document" || change.kind !== "change") return false;
								if (change.record.kind === LiveDoc.definition.kind) return change.value.run !== undefined;
								if (change.record.kind !== InboxDoc.definition.kind || !Array.isArray(change.value.items))
									return false;
								return change.value.items.some(
									(item) =>
										typeof item === "object" && item !== null && "mode" in item && item.mode !== "write",
								);
							})
						)
							lastActivity = performance.now();
					},
					end: close,
				});
			}
			busy.set(1);
			clearTimeout(timer);
			timer = setTimeout(close, IDLE_LEASE_MS);
			const pending = await harness.commit(async (tx) => {
				let cursor: Awaited<ReturnType<typeof tx.scanConversations>>["next"];
				do {
					const page = await tx.scanConversations({}, 100, cursor);
					for (const { id } of page.items) {
						const live = await tx.doc(LiveDoc, id);
						const inbox = await tx.doc(InboxDoc, id);
						if (live.run !== undefined || inbox.items.some((item) => item.mode !== "write")) return true;
					}
					cursor = page.next;
				} while (cursor !== undefined);
				return false;
			}, ctx);
			const active = pending || current.durable.wake().active || harness !== current.durable;
			if (active) lastActivity = performance.now();
			return { busy: active, idleFor: active ? 0 : Math.floor(performance.now() - lastActivity), mainInput };
		};
	});
	return (ctx: Context) => (read === undefined ? Promise.resolve(unavailable) : read(ctx));
}
