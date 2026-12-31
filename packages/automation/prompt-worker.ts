import { allow, constant, deny, type FacetHost, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { observeIdle } from "./idle-worker.ts";
import { automationPlugin } from "./plugin.ts";
import { PromptWorker } from "./workflow.ts";

const WorkflowEntry = automationPlugin.id("prompt");

export function servePromptWorker(host: FacetHost<PiRoamPrincipal>) {
	const idle = observeIdle(host);
	host.serve(
		PromptWorker,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const settings = self.registry(SessionSettings);
			return {
				idle: (_, ctx) => idle(ctx),
				location: async (_, ctx) => {
					const current = await until(settings, (value) => value !== undefined, ctx);
					return current?.known ? current.location : null;
				},
				main: async (_, ctx) => {
					const current = await until(settings, (value) => value !== undefined, ctx);
					return current?.known && !current.ended ? current.main : null;
				},
				send: async ({ conversation, prompt, request, name, location }, ctx) => {
					const open = await until(harness, (value) => value !== undefined, ctx);
					if (!open || open.closing) return { outcome: "skip", reason: "Pinned main conversation is unavailable" };
					await open.ready(ctx);
					const target = await open.durable.conversation(conversationId(conversation), ctx);
					const current = settings.value;
					if (!target || open.closing || !current?.known || current.ended || current.main !== conversation)
						return { outcome: "skip", reason: "Pinned main conversation is unavailable" };
					if (
						location !== undefined &&
						(current.location?.machine !== location?.machine || current.location?.folder !== location?.folder)
					)
						return { outcome: "skip", reason: "Pinned target changed" };
					await open.submit(
						conversation,
						{
							text: prompt,
							author: { kind: "plugin", plugin: automationPlugin.name, name },
							entry: { kind: WorkflowEntry, data: null },
							requestId: request,
							whenBusy: "followUp",
						},
						ctx,
					);
					return { outcome: "accepted" };
				},
			};
		},
		{ admit: (_, who) => constant(who.kind === "server" ? allow({}) : deny("automation: server only")) },
	);
}
