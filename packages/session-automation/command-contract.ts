import {
	arr,
	bool,
	type Ctx,
	int,
	lit,
	method,
	obj,
	oneOf,
	opt,
	type PiRoamPrincipal,
	Session,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { automationPlugin } from "./plugin.ts";

const MAX_ARGUMENT = 20_000;
const CommandId = str({ min: 1, max: 200 });
const Version = int({ min: 1 });
const Reference = int({ min: 1 });

/** A version identifies the meaning of both the argument and the receipt for an adapter. */
export const CommandSelection = obj({ id: CommandId, version: Version, argument: opt(str({ max: MAX_ARGUMENT })) });
export type CommandSelection = Static<typeof CommandSelection>;

export const CommandDescription = obj({
	id: CommandId,
	version: Version,
	label: str({ min: 1, max: 200 }),
	argument: opt(obj({ label: str({ min: 1, max: 200 }), max: int({ min: 1, max: MAX_ARGUMENT }) })),
	confirm: opt(str({ min: 1, max: 500 })),
});
export type CommandDescription = Static<typeof CommandDescription>;

export const CommandReceipt = obj({ kind: lit("command"), id: CommandId, version: Version, reference: Reference });
export type CommandReceipt = Static<typeof CommandReceipt>;

const CommandStop = oneOf("unavailable", "skip", "failed", "unknown");
const CommandResult = union([CommandStop, oneOf("pending", "applied", "noop")]);
export type CommandResult = Static<typeof CommandResult>;

/** Adapters receive a pinned conversation, never a user-supplied route. Reconcile must only read. */
export type CommandAdapter = {
	readonly description: CommandDescription;
	validate(argument: string | undefined): boolean;
	dispatch(
		conversation: Static<typeof ConversationKey>,
		argument: string | undefined,
		ctx: Ctx<PiRoamPrincipal>,
	): Promise<number | "skip" | "failed">;
	reconcile(
		conversation: Static<typeof ConversationKey>,
		reference: number,
		ctx: Ctx<PiRoamPrincipal>,
	): Promise<CommandResult>;
};

/** Worker contributions share this registry by name and version, not JS module identity. */
export const ScheduledCommands = automationPlugin.registry<CommandAdapter, readonly CommandAdapter[]>("commands", {
	version: 1,
});

export const CommandWorker = automationPlugin.remote("command-worker", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		list: method(obj({}), arr(CommandDescription)),
		validate: method(CommandSelection, bool()),
		dispatch: method(
			obj({ conversation: ConversationKey, command: CommandSelection }),
			union([CommandReceipt, CommandStop]),
		),
		reconcile: method(obj({ conversation: ConversationKey, receipt: CommandReceipt }), CommandResult),
	},
});
