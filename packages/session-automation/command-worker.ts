import {
	allow,
	constant,
	deny,
	type FacetHost,
	invalid,
	type PiRoamPrincipal,
	until,
} from "@earendil-works/pi-roam/v1";
import { SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { type CommandAdapter, type CommandSelection, CommandWorker, ScheduledCommands } from "./command-contract.ts";

function validArgument(adapter: CommandAdapter, argument: string | undefined): boolean {
	return (
		(argument === undefined ||
			(adapter.description.argument !== undefined && argument.length <= adapter.description.argument.max)) &&
		adapter.validate(argument)
	);
}

export function serveCommandWorker(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ScheduledCommands, {
		compose: (table) => {
			const adapters = table.map(({ value }) => value);
			// An ambiguous ID must never resolve to whichever provider happens to load first.
			return adapters.filter(
				({ description: { id } }) => adapters.filter((a) => a.description.id === id).length === 1,
			);
		},
	});
	host.serve(
		CommandWorker,
		(_params, _principal, _admitted, self) => {
			const adapters = self.registry(ScheduledCommands);
			const settings = self.registry(SessionSettings);
			const find = ({ id, version }: Pick<CommandSelection, "id" | "version">) =>
				adapters.value.find(({ description }) => description.id === id && description.version === version);
			return {
				list: async () => adapters.value.map(({ description }) => description),
				validate: async (command) => {
					const adapter = find(command);
					return adapter !== undefined && validArgument(adapter, command.argument);
				},
				dispatch: async ({ conversation, command }, ctx) => {
					const current = await until(settings, (value) => value !== undefined, ctx);
					if (!current?.known || current.ended || current.main !== conversation) return "skip";
					const adapter = find(command);
					if (!adapter) return "unavailable";
					if (!validArgument(adapter, command.argument)) return "failed";
					const reference = await adapter.dispatch(conversation, command.argument, ctx);
					if (typeof reference !== "number") return reference;
					if (!Number.isSafeInteger(reference) || reference < 1)
						throw invalid("args", "automation: command adapter returned an invalid reference");
					return { kind: "command", id: command.id, version: command.version, reference };
				},
				reconcile: async ({ conversation, receipt }, ctx) => {
					const adapter = find(receipt);
					return adapter ? adapter.reconcile(conversation, receipt.reference, ctx) : "unknown";
				},
			};
		},
		{ admit: (_, who) => constant(who.kind === "server" ? allow({}) : deny("automation: server only")) },
	);
}
