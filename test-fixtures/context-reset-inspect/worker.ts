import { defineFacet, obj, until, withTicks } from "@earendil-works/pi-roam/v1";
import { conversationId, conversationKey } from "@earendil-works/pi-roam/v1/harness";
import {
	admitBySessionAccess,
	defineExtension,
	defineTool,
	GenerationTask,
	hook,
	type SubmissionId,
} from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, type HeldThing, HeldThings, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { ResetSettings } from "../../packages/context-reset/settings.ts";
import { Inspect } from "./own.ts";

let holding = false;
const requests: (readonly unknown[])[] = [];
export default defineFacet((host, self) => {
	self.contribute(HarnessPlugins, [
		defineExtension({
			name: "henn1001.context-reset-test-inspect.wait",
			hooks: [
				hook(GenerationTask, {
					beforeRequest: (request) => {
						requests.push(request.messages);
					},
				}),
			],
			tools: [
				defineTool({
					name: "reset_test_wait",
					direct: true,
					description: "Hold a test run briefly.",
					parameters: obj({}),
					execute: async () => {
						await new Promise((resolve) => setTimeout(resolve, 10000));
						return { output: [{ type: "text", text: "done" }] };
					},
				}),
			],
		}),
	]);
	host.serve(
		Inspect,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const heldThings = self.registry(HeldThings);
			return {
				effective: async (ctx) => {
					const value = await until(heldThings, (found) => found !== undefined, ctx);
					const nearest = value?.things.get(ResetSettings.name)?.at(-1) as
						| HeldThing<typeof ResetSettings>
						| undefined;
					const readable =
						nearest && nearest.ref.state.value.kind === "live" ? withTicks(nearest.ref, "read") : undefined;
					return readable ? { thing: nearest!.thing, note: await until(readable.note, () => true, ctx) } : null;
				},
				keepAndAbort: async (ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					const root = await open.durable.root(ctx);
					await root.submit(
						{ type: "input", content: "Kept queued input", whenBusy: "followUp", onAbort: "keep" },
						ctx,
					);
					await root.abort(ctx);
					await root.waitForIdle(ctx);
					return null;
				},
				requests: () => requests,
				compactSmall: async (ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					await (await open.durable.root(ctx)).configure(
						{ compaction: { enabled: false, keepRecentTokens: 1 } },
						ctx,
					);
					return null;
				},
				receipts: async ({ ids }, ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					return Promise.all(
						ids.map(async (id) => (await open.durable.submission(id as SubmissionId, ctx))!.status(ctx)),
					);
				},
				holding: () => holding,
				hold: async (ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					const root = await open.durable.root(ctx);
					await root.commit(async (tx) => {
						await root.admit(tx, { type: "input", content: "Race input", whenBusy: "followUp" });
						holding = true;
						try {
							await new Promise((resolve) => setTimeout(resolve, 5000));
						} finally {
							holding = false;
						}
					}, ctx);
					return null;
				},
				legacyReset: async ({ note }, ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					await (await open.durable.root(ctx)).reset(note, ctx);
					return null;
				},
				create: async (ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					return conversationKey(
						(await open.durable.createConversation({ ownership: { kind: "ownerless" } }, ctx)).id,
					);
				},
				conversation: async ({ conversation }, ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					const target = (await open.durable.conversation(conversationId(conversation), ctx))!;
					return (await target.entries({}, 100, undefined, ctx)).items;
				},
				read: async (ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					const root = await open.durable.root(ctx);
					return {
						entries: (await root.entries({}, 100, undefined, ctx)).items,
						submissions: (await open.durable.inspect(ctx)).submissions,
					};
				},
			};
		},
		{ admit: admitBySessionAccess(Inspect) },
	);
});
