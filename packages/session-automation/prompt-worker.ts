import {
	allow,
	constant,
	contribute,
	deny,
	type FacetHost,
	invalid,
	type PiRoamPrincipal,
	until,
} from "@earendil-works/pi-roam/v1";
import { conversationId, drawnInput } from "@earendil-works/pi-roam/v1/harness";
import { defineDocFamily, GenerationTask, hook, LiveDoc, type SubmissionId } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins, SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { observeIdle } from "./idle-worker.ts";
import { automationPlugin } from "./plugin.ts";
import { PromptWorker } from "./workflow.ts";

const WorkflowEntry = automationPlugin.id("prompt");

/** A marker is written only on an observed run end. Its absence is never evidence of success. */
const PromptEnd = defineDocFamily({
	kind: automationPlugin.id("prompt-end"),
	scope: "session",
	version: 1,
	family: true,
	initial: (_seed: null) => ({ conversation: 0, answer: 0, task: 0, clean: false as boolean }),
	checkpointWhen: () => true,
});

export function servePromptWorker(host: FacetHost<PiRoamPrincipal>) {
	const idle = observeIdle(host);
	contribute(host, automationPlugin.id("prompt-end-observer"), (self) => {
		const open = self.registry(SessionHarness);
		self.contribute(HarnessPlugins, [
			{
				name: automationPlugin.id("workflow-prompts"),
				hooks: [
					hook(GenerationTask, {
						onRunEnd: async (end, api, ctx) => {
							const harness = open.value?.durable;
							if (harness === undefined || end.kind !== "answered") return;
							const range = { minEntryId: end.first, maxEntryId: end.last };
							let cursor: Awaited<ReturnType<typeof api.entries>>["next"];
							const requests: string[] = [];
							do {
								const page = await api.entries(range, 100, cursor, ctx);
								for (const entry of page.items) {
									if (entry.kind !== WorkflowEntry) continue;
									const input = drawnInput(entry);
									if (
										input?.author.kind === "plugin" &&
										input.author.plugin === automationPlugin.name &&
										typeof input.data === "string"
									)
										requests.push(input.data);
								}
								cursor = page.next;
							} while (cursor !== undefined);
							if (requests.length === 0) return;
							await harness.commit(async (tx) => {
								for (const request of requests) {
									const record = await tx.submissionByRequest(api.conversationId, request);
									if (record?.type !== "input" || record.status !== "done" || record.answer !== end.answer)
										continue;
									const marker = await tx.doc(PromptEnd, request, null);
									marker.conversation = api.conversationId;
									marker.answer = end.answer;
									marker.task = end.taskId;
									marker.clean = end.cut === undefined;
								}
							}, ctx);
						},
					}),
				],
			},
		]);
	});
	host.serve(
		PromptWorker,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const settings = self.registry(SessionSettings);
			return {
				idle: (_, ctx) => idle(ctx),
				main: async (_, ctx) => {
					const current = await until(settings, (value) => value !== undefined, ctx);
					return current?.known && !current.ended ? current.main : null;
				},
				send: async ({ conversation, prompt, request, name }, ctx) => {
					const open = await until(harness, (value) => value !== undefined, ctx);
					if (open === undefined || open.closing) throw invalid("args", "automation: session harness is closed");
					return open.submit(
						conversation,
						{
							text: prompt,
							author: { kind: "plugin", plugin: automationPlugin.name, name },
							entry: { kind: WorkflowEntry, data: request },
							requestId: request,
							whenBusy: "followUp",
						},
						ctx,
					);
				},
				result: async ({ conversation, request, receipt }, ctx) => {
					const open = await until(harness, (value) => value !== undefined, ctx);
					if (open === undefined || open.closing) return "unknown";
					const submission = await open.durable.submission(receipt as SubmissionId, ctx);
					if (submission === undefined) return "unknown";
					const record = await submission.status(ctx);
					if (
						record.type !== "input" ||
						record.conversationId !== conversationId(conversation) ||
						record.requestId !== request
					)
						return "unknown";
					if (record.status === "unanswered") return "failed";
					if (record.status !== "done") return "pending";
					const marker = await open.durable.snapshot(PromptEnd, request, ctx);
					if (marker?.answer === record.answer && marker.conversation === record.conversationId)
						return marker.clean ? "success" : "failed";
					const live = await open.durable.snapshot(LiveDoc, record.conversationId, ctx);
					return live?.run?.afterRun?.summary?.answer === record.answer ? "pending" : "unknown";
				},
			};
		},
		{ admit: (_, who) => constant(who.kind === "server" ? allow({}) : deny("automation: server only")) },
	);
}
