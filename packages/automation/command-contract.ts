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

/** A version identifies an adapter and its argument contract. */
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

/** Admission is final for the scheduler, even when the admitted work is still queued. */
export const AdmissionOutcome = union([
	obj({ outcome: lit("accepted") }),
	obj({ outcome: oneOf("skip", "failed"), reason: str({ min: 1, max: 500 }) }),
]);
export type AdmissionOutcome = Static<typeof AdmissionOutcome>;

/** Adapters receive a pinned conversation, never a user-supplied route. */
export type CommandAdapter = {
	readonly description: CommandDescription;
	validate(argument: string | undefined): boolean;
	dispatch(
		conversation: Static<typeof ConversationKey>,
		argument: string | undefined,
		ctx: Ctx<PiRoamPrincipal>,
	): Promise<AdmissionOutcome>;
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
		dispatch: method(obj({ conversation: ConversationKey, command: CommandSelection }), AdmissionOutcome),
	},
});
