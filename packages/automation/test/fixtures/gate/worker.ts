import { allow, constant, contribute, defineFacet, deny, until } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { GenerationTask, hook } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { Gate, gatePlugin } from "./contract.ts";

export default defineFacet((host) => {
	const entered = Promise.withResolvers<void>();
	let rootToIgnore: number | undefined;
	const clock = performance.now.bind(performance);
	let offset = 0;
	const opened = Promise.withResolvers<void>();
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
	contribute(host, gatePlugin.id("hook"), (self) => {
		self.contribute(HarnessPlugins, [
			{
				name: gatePlugin.name,
				hooks: [
					hook(GenerationTask, {
						beforeRequest: async (_, api, ctx) => {
							if (api.conversationId !== rootToIgnore) await waitForTest(ctx.abortSignal);
							return undefined;
						},
					}),
				],
			},
		]);
	});
	host.serve(
		Gate,
		(_params, _who, _admitted, self) => {
			const open = self.registry(SessionHarness);
			const settings = self.registry(SessionSettings);
			return {
				blockOutside: async ({ root }) => {
					rootToIgnore = conversationId(root);
					return null;
				},
				continueMain: async (_, ctx) => {
					const harness = (await until(open, (value) => value !== undefined, ctx))!;
					const current = settings.value;
					const main = current?.known && !current.ended ? current.main : null;
					if (main == null) throw new Error("No main conversation");
					const target = (await harness.durable.conversation(conversationId(main), ctx))!;
					await (await target.submit({ type: "continue" }, ctx)).wait(ctx);
					return null;
				},
				queuedInputs: async (_, ctx) => {
					const harness = await until(open, (value) => value !== undefined, ctx);
					return (await harness!.durable.inspect(ctx)).submissions.filter(
						(item) => item.type === "input" && item.status === "queued",
					).length;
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
			};
		},
		{ admit: (_, who) => constant(who.kind === "server" ? allow({}) : deny("test server only")) },
	);
});
