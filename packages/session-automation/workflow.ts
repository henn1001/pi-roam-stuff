import {
	arr,
	type Brand,
	bool,
	EpochMs,
	int,
	lit,
	method,
	nul,
	obj,
	oneOf,
	opt,
	Server,
	Session,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { CommandDescription, CommandReceipt, CommandSelection } from "./command-contract.ts";
import { automationPlugin } from "./plugin.ts";

/** Shared limits for both settings workflows and the original schedule tools. */
export const NAME_MAX = 100;
export const PROMPT_MAX = 20_000;
export type ScheduleId = Brand<string, "henn1001.session-automation.schedule">;
export const ScheduleId = str<ScheduleId>({ min: 1, max: 64 });

export const WorkflowOutcome = oneOf("success", "skip", "failed", "unknown");
export type WorkflowOutcome = Static<typeof WorkflowOutcome>;

/** A trigger as supplied by session settings. Time-based deadlines are derived at save time. */
export const WorkflowTrigger = union([
	obj({ kind: lit("delay"), minutes: int({ min: 1, max: 525_600 }) }),
	obj({ kind: lit("interval"), minutes: int({ min: 15, max: 525_600 }) }),
	obj({ kind: lit("cron"), expression: str({ min: 1, max: 200 }), timeZone: str({ min: 1, max: 100 }) }),
	obj({ kind: lit("idle"), minutes: int({ min: 1, max: 525_600 }) }),
]);
export type WorkflowTrigger = Static<typeof WorkflowTrigger>;

/** The current action vocabulary. Keep the tag in storage and in occurrence snapshots. */
const PromptAction = obj({ kind: lit("prompt"), prompt: str({ min: 1, max: PROMPT_MAX }) });
export const WorkflowAction = union([PromptAction, obj({ kind: lit("command"), command: CommandSelection })]);
export type WorkflowAction = Static<typeof WorkflowAction>;

/** Session comes from the admitted settings object, never from the definition. */
const definitionFields = {
	name: str({ min: 1, max: NAME_MAX }),
	trigger: WorkflowTrigger,
};
export const PromptWorkflowV1 = obj({ ...definitionFields, actions: arr(PromptAction, { min: 1 }) });
export const WorkflowDefinition = obj({ ...definitionFields, actions: arr(WorkflowAction, { min: 1 }) });
export type WorkflowDefinition = Static<typeof WorkflowDefinition>;

/** A definition saved for an existing session. The session itself is fixed by the settings reference. */
export const SavedWorkflow = obj({
	schedule: ScheduleId,
	definition: WorkflowDefinition,
	enabled: bool(),
	nextAt: EpochMs,
	inFlight: bool(),
	outcome: opt(WorkflowOutcome),
	message: str(),
	commandProgress: opt(str()),
});
export type SavedWorkflow = Static<typeof SavedWorkflow>;

/** Configure is checked against the session's agent, independently of access to the tools-switch thing. */
export const WorkflowSettings = automationPlugin.remote("settings", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		list: method(obj({}), arr(SavedWorkflow)),
		commands: method(obj({}), arr(CommandDescription)),
		save: method(
			obj({ schedule: opt(ScheduleId), definition: WorkflowDefinition, confirmed: opt(bool()) }),
			SavedWorkflow,
		),
		enable: method(obj({ schedule: ScheduleId, enabled: bool() }), SavedWorkflow),
		remove: method(obj({ schedule: ScheduleId }), nul()),
	},
	ticks: { configure: { gives: ["list", "commands", "save", "enable", "remove"] } },
});

/** Server-only access to the occurrence's session worker. Each send names its pinned conversation and request. */
export const PromptWorker = automationPlugin.remote("prompt-worker", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		idle: method(obj({}), obj({ busy: bool(), idleFor: int({ min: 0 }) })),
		main: method(obj({}), union([ConversationKey, nul()])),
		send: method(
			obj({ conversation: ConversationKey, prompt: str(), request: str({ min: 1, max: 200 }), name: str() }),
			int(),
		),
		result: method(
			obj({ conversation: ConversationKey, request: str(), receipt: int({ min: 1 }) }),
			oneOf("pending", "success", "failed", "unknown"),
		),
	},
});

/** Pinned occurrence and its last committed dispatch state. The workflow can be edited without changing this list. */
const occurrenceFields = {
	id: str(),
	name: str(),
	conversation: ConversationKey,
	slot: int(),
};
const occurrenceProgress = { index: int({ min: 0 }), state: oneOf("claimed", "dispatching", "sent") };
const PromptReceipt = int({ min: 1 });
export const PromptOccurrenceV1 = obj({
	...occurrenceFields,
	actions: arr(PromptAction, { min: 1 }),
	...occurrenceProgress,
	receipt: opt(PromptReceipt),
});
export const Occurrence = obj({
	...occurrenceFields,
	actions: arr(WorkflowAction, { min: 1 }),
	...occurrenceProgress,
	receipt: opt(union([PromptReceipt, CommandReceipt])),
});
export type Occurrence = Static<typeof Occurrence>;

/** The current schedule state. An idle check time is not a predicted occurrence time. */
export function workflowState(
	trigger: WorkflowTrigger,
	state: { readonly enabled: boolean; readonly inFlight?: boolean; readonly nextAt: number },
	now = Date.now(),
): "Running" | "Paused" | "Done" | "Due" | "Waiting" {
	if (state.inFlight) return "Running";
	if (!state.enabled) return "Paused";
	if (trigger.kind === "idle") return "Waiting";
	if (state.nextAt === 0) return "Done";
	return state.nextAt <= now ? "Due" : "Waiting";
}
