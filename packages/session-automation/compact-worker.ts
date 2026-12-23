import { contribute, type FacetHost, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { type CompactionResult, CompactionTask, type TaskId } from "@earendil-works/pi-roam/v1/worker";
import { SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { ScheduledCommands } from "./command-contract.ts";
import { automationPlugin } from "./plugin.ts";

export function contributeCompact(host: FacetHost<PiRoamPrincipal>): void {
	contribute(host, automationPlugin.id("compact-command"), (self) => {
		const harness = self.registry(SessionHarness);
		const settings = self.registry(SessionSettings);
		self.contribute(ScheduledCommands, {
			description: {
				id: automationPlugin.id("compact"),
				version: 1,
				label: "Compact context",
				argument: { label: "Compaction instructions (optional)", max: 20_000 },
			},
			validate: () => true,
			dispatch: async (conversation, instructions, ctx) => {
				const open = await until(harness, (value) => value !== undefined, ctx);
				if (!open || open.closing) return "skip";
				await open.ready(ctx);
				const target = await open.durable.conversation(conversationId(conversation), ctx);
				const current = settings.value;
				if (!target || open.closing || !current?.known || current.ended || current.main !== conversation)
					return "skip";
				return target.compact(instructions || undefined, ctx);
			},
			reconcile: async (conversation, reference, ctx) => {
				const open = await until(harness, (value) => value !== undefined, ctx);
				if (!open || open.closing) return "unknown";
				const target = conversationId(conversation);
				const task = await open.durable.getTask(reference as TaskId<CompactionResult>, ctx);
				if (!task || task.kind !== CompactionTask.definition.name || task.conversationId !== target)
					return "unknown";
				if (task.state.status !== "terminal") return "pending";
				const { outcome } = task.state;
				if (outcome.status !== "completed") return "failed";
				const { entryId, submissionId } = outcome.result;
				if (entryId !== undefined) return "applied";
				if (submissionId === undefined) return "noop";
				const submission = await open.durable.submission(submissionId, ctx);
				const record = await submission?.status(ctx);
				if (record?.type !== "write" || record.conversationId !== target) return "unknown";
				return record.status === "done" ? "applied" : record.status === "queued" ? "pending" : "failed";
			},
		});
	});
}
