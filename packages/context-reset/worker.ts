import {
	type Ctx,
	contribute,
	defineFacet,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	type StoreSelf,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type ConversationKey, conversationId } from "@earendil-works/pi-roam/v1/harness";
import { admitBySessionAccess, ResetEntry, type SubmissionId } from "@earendil-works/pi-roam/v1/worker";
import {
	type HeldThing,
	HeldThings,
	SessionHarness,
	SessionSettings,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ScheduledCommands } from "../session-automation/command-contract.ts";
import { ContextReset } from "./own.ts";
import { contextReset } from "./plugin.ts";
import { ResetSettings } from "./settings.ts";

function resetOperation(self: Pick<StoreSelf<PiRoamPrincipal>, "registry">) {
	const harness = self.registry(SessionHarness);
	const settings = self.registry(SessionSettings);
	const holding = self.registry(HeldThings);
	return {
		async submit(conversation: ConversationKey, ctx: Ctx<PiRoamPrincipal>) {
			const open = await until(harness, (value) => value !== undefined, ctx);
			if (!open || open.closing) return { skip: "session harness is closing" } as const;
			const target = await open.durable.conversation(conversationId(conversation), ctx);
			if (!target) return { skip: "conversation not found in session" } as const;
			const isMain = () => {
				const current = settings.value;
				return current?.known && !current.ended && current.main === conversation;
			};
			if (!isMain()) return { skip: "target is not the session's main conversation" } as const;
			const held = await until(holding, (value) => value !== undefined, ctx);
			const nearest = held?.things.get(ResetSettings.name)?.at(-1) as HeldThing<typeof ResetSettings> | undefined;
			if (!nearest) return { failed: "reset message is unavailable" } as const;
			await until(nearest.ref.state, (state) => state.kind !== "loading", ctx);
			const readable = nearest.ref.state.value.kind === "live" ? withTicks(nearest.ref, "read") : undefined;
			if (!readable) return { failed: "reset message is unavailable" } as const;
			const note = await until(readable.note, () => true, ctx);
			if (holding.value?.things.get(ResetSettings.name)?.at(-1)?.thing !== nearest.thing)
				return { failed: "reset message changed while resolving" } as const;
			if (!isMain() || open.closing) return { skip: "target is not the session's main conversation" } as const;
			// This is the passive write Conversation.reset makes; submit retains its own receipt.
			const submission = await target.submit(
				{
					type: "write",
					entry: {
						kind: ResetEntry.kind,
						head: "self",
						model: [{ role: "user", content: note, timestamp: Date.now() }],
					},
				},
				ctx,
			);
			return { submission } as const;
		},
		async read(conversation: ConversationKey, receipt: number, ctx: Ctx<PiRoamPrincipal>) {
			const open = await until(harness, (value) => value !== undefined, ctx);
			if (!open || open.closing) return "unknown";
			const submission = await open.durable.submission(receipt as SubmissionId, ctx);
			const record = await submission?.status(ctx);
			if (record?.type !== "write" || record.conversationId !== conversationId(conversation)) return "unknown";
			return record.status === "done" ? "applied" : record.status === "queued" ? "pending" : "failed";
		},
	};
}

export default defineFacet((host, self) => {
	thingHarness(self, ResetSettings, () => ({}));
	contribute(host, contextReset.id("scheduled-command"), (self) => {
		const reset = resetOperation(self);
		self.contribute(ScheduledCommands, {
			description: {
				id: contextReset.id("reset"),
				version: 1,
				label: "Reset context",
				confirm:
					"Allow this workflow to reset the main conversation without asking each time? The transcript is kept.",
			},
			validate: (argument) => argument === undefined,
			dispatch: async (conversation, _, ctx) => {
				const result = await reset.submit(conversation, ctx);
				return result.submission?.id ?? (result.skip !== undefined ? "skip" : "failed");
			},
			reconcile: reset.read,
		});
	});
	host.serve(
		ContextReset,
		(_params, _principal, _admitted, self) => {
			const reset = resetOperation(self);
			return {
				reset: async ({ conversation }, ctx) => {
					if (ctx.principal?.kind !== "person" || ctx.principal.signIn === undefined)
						throw forbidden("context-reset: only a signed-in person can reset context");
					const result = await reset.submit(conversation, ctx);
					if (result.submission === undefined)
						throw invalid("args", `context-reset: ${result.skip ?? result.failed}`);
					// Admission succeeded even if the status read fails; never invite an automatic retry.
					const status = await result.submission.status(ctx).catch(() => undefined);
					if (status?.status === "unanswered") throw invalid("args", "context-reset: reset was not placed");
					return status?.status === "done" ? "placed" : "pending";
				},
			};
		},
		{ admit: admitBySessionAccess(ContextReset) },
	);
});
