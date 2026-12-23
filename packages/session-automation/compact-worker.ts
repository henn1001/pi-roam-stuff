import { contribute, type FacetHost, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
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
				if (!open || open.closing) return { outcome: "skip", reason: "Pinned main conversation is unavailable" };
				await open.ready(ctx);
				const target = await open.durable.conversation(conversationId(conversation), ctx);
				const current = settings.value;
				if (!target || open.closing || !current?.known || current.ended || current.main !== conversation)
					return { outcome: "skip", reason: "Pinned main conversation is unavailable" };
				await target.compact(instructions || undefined, ctx);
				return { outcome: "accepted" };
			},
		});
	});
}
