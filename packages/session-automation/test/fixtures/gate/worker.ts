import { allow, constant, contribute, defineFacet, deny, until } from "@earendil-works/pi-roam/v1";
import { conversationId, conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { defineTask, GenerationTask, hook, hookTask } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { Gate, gatePlugin } from "./contract.ts";

export default defineFacet((host) => {
	const entered = Promise.withResolvers<void>();
	let rootToIgnore: number | undefined;
	const clock = performance.now.bind(performance);
	let offset = 0;
	const opened = Promise.withResolvers<void>();
	let holdAfter = false;
	const waitForTest = async (signal: AbortSignal | undefined) => {
		entered.resolve();
		const aborted = () => opened.resolve();
		signal?.addEventListener("abort", aborted, { once: true });
		try {
			await opened.promise;
		} finally {
			signal?.removeEventListener("abort", aborted);
		}
	};
	const AfterAnswer = defineTask({
		name: gatePlugin.id("after-answer"),
		version: 1,
		initial: (_input: null) => ({ phase: "hold" as const }),
		phases: {
			hold: async (_, runtime, ctx) => {
				await waitForTest(ctx.abortSignal);
				await runtime.commit(() => ({ status: "terminal", outcome: { status: "completed", result: null } }), ctx);
			},
		},
		abort: async (_, runtime, ctx) => {
			await runtime.commit(() => ({ status: "terminal", outcome: { status: "aborted" } }), ctx);
		},
	});
	contribute(host, gatePlugin.id("hook"), (self) => {
		self.contribute(HarnessPlugins, [
			{
				name: gatePlugin.name,
				tasks: [AfterAnswer],
				hooks: [
					hook(GenerationTask, {
						beforeRequest: async (_, api, ctx) => {
							if (!holdAfter && api.conversationId !== rootToIgnore) await waitForTest(ctx.abortSignal);
							return undefined;
						},
						afterRun: () => (holdAfter ? { tasks: [hookTask(AfterAnswer, null)] } : undefined),
					}),
				],
			},
		]);
	});
	host.serve(
		Gate,
		(_params, _who, _admitted, self) => {
			const open = self.registry(SessionHarness);
			return {
				blockAfterAnswer: async () => {
					holdAfter = true;
					return null;
				},
				blockOutside: async ({ root }) => {
					rootToIgnore = conversationId(root);
					return null;
				},
				pid: async () => process.pid,
				pendingInputs: async (_, ctx) => {
					const harness = await until(open, (value) => value !== undefined, ctx);
					return (await harness!.durable.inspect(ctx)).submissions.filter((item) => item.type === "input").length;
				},
				advanceIdleClock: async ({ ms }) => {
					offset += ms;
					Object.defineProperty(performance, "now", { configurable: true, value: () => clock() + offset });
					return null;
				},
				wait: async () => {
					await entered.promise;
					return null;
				},
				unblock: async () => {
					opened.resolve();
					return null;
				},
				omitMarker: async ({ conversation }, ctx) => {
					const harness = await until(open, (value) => value !== undefined, ctx);
					const target = await harness!.durable.conversation(conversationId(conversation), ctx);
					const agent = await target!.agent(ctx);
					await target!.configure(
						{
							extensions: agent.extensions.filter(
								(extension) => extension.name !== "henn1001.session-automation.workflow-prompts",
							),
						},
						ctx,
					);
					return null;
				},
				createConversation: async (_, ctx) => {
					const harness = await until(open, (value) => value !== undefined, ctx);
					const other = await harness!.durable.createConversation({ ownership: { kind: "ownerless" } }, ctx);
					return conversationKey(other.id);
				},
			};
		},
		{ admit: (_, who) => constant(who.kind === "server" ? allow({}) : deny("test server only")) },
	);
});
