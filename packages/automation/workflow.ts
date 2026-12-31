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
import { ConversationKey, Location } from "@earendil-works/pi-roam/v1/harness";
import { AdmissionOutcome, CommandSelection } from "./command-contract.ts";
import { automationPlugin } from "./plugin.ts";

/** Shared limits for both settings workflows and the original schedule tools. */
export const NAME_MAX = 100;
export const PROMPT_MAX = 20_000;
export type ScheduleId = Brand<string, "henn1001.automation.schedule">;
export const ScheduleId = str<ScheduleId>({ min: 1, max: 64 });

export const WorkflowOutcome = oneOf("accepted", "skip", "failed", "unknown");
export type WorkflowOutcome = Static<typeof WorkflowOutcome>;

export const workflowOutcomeLabel: Record<WorkflowOutcome, string> = {
	accepted: "Accepted",
	skip: "Skipped",
	failed: "Failed",
	unknown: "Unknown",
};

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
export const WorkflowAction = PromptAction;
const StoredAction = union([PromptAction, obj({ kind: lit("command"), command: CommandSelection })]);
export type WorkflowAction = Static<typeof WorkflowAction>;

/** Session comes from the admitted settings object, never from the definition. */
const definitionFields = {
	name: str({ min: 1, max: NAME_MAX }),
	trigger: WorkflowTrigger,
};
export const Precheck = obj({ command: str({ min: 1, max: 20_000 }), timeoutSeconds: int({ min: 1, max: 600 }) });
export type Precheck = Static<typeof Precheck>;
export const PrecheckDiagnostics = obj({
	outcome: oneOf("pass", "nonzero", "timeout", "launch-error", "unsupported", "offline", "denied", "unknown"),
	exitCode: opt(int()),
	stdout: opt(str()),
	stderr: opt(str()),
	stdoutTruncated: opt(bool()),
	stderrTruncated: opt(bool()),
});
export type PrecheckDiagnostics = Static<typeof PrecheckDiagnostics>;
export const WorkflowTarget = obj({
	host: str(),
	hostLabel: opt(str()),
	folder: str(),
	reachable: bool(),
	shellAllowed: bool(),
});
export const DEFAULT_GRACE_MINUTES = 720;
const options = { graceMinutes: opt(int({ min: 1, max: 525_600 })), precheck: opt(Precheck) };
export const WorkflowDefinition = obj({ ...definitionFields, ...options, action: WorkflowAction });
export const StoredDefinition = obj({ ...definitionFields, action: StoredAction });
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
		target: method(obj({}), WorkflowTarget),
		testPrecheck: method(obj({ precheck: Precheck, confirmed: bool() }), PrecheckDiagnostics),
		save: method(
			obj({ schedule: opt(ScheduleId), definition: WorkflowDefinition, confirmed: opt(bool()) }),
			SavedWorkflow,
		),
		enable: method(obj({ schedule: ScheduleId, enabled: bool() }), SavedWorkflow),
		remove: method(obj({ schedule: ScheduleId }), nul()),
	},
	ticks: { configure: { gives: ["list", "target", "testPrecheck", "save", "enable", "remove"] } },
});

/** Admission request IDs carry this tag for After idle prompts, not for timed prompts. */
export const IDLE_REQUEST_PREFIX = "henn1001.automation:idle:";

export const IdleEvidence = obj({ busy: bool(), idleFor: int({ min: 0 }), mainInput: int({ min: 0 }) });
export type IdleEvidence = Static<typeof IdleEvidence>;

/** Server-only access to the occurrence's session worker. Each send names its pinned conversation and request. */
export const PromptWorker = automationPlugin.remote("prompt-worker", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		idle: method(obj({}), IdleEvidence),
		location: method(obj({}), union([Location, nul()])),
		main: method(obj({}), union([ConversationKey, nul()])),
		send: method(
			obj({
				conversation: ConversationKey,
				location: opt(union([Location, nul()])),
				prompt: str({ min: 1, max: PROMPT_MAX + 1_000 }),
				request: str({ min: 1, max: 200 }),
				name: str(),
			}),
			AdmissionOutcome,
		),
	},
});

/** The v1 cell shape is frozen for the schedules v2/v3 table fingerprints. */
const occurrenceFields = {
	id: str(),
	name: str(),
	conversation: ConversationKey,
	slot: int(),
};
export const StoredOccurrenceV1 = obj({ ...occurrenceFields, action: StoredAction });

/** A committed dispatch marker. Tool schedules include their legacy prompt wrapper. */
export const Occurrence = obj({
	...occurrenceFields,
	action: union([
		obj({ kind: lit("prompt"), prompt: str({ min: 1, max: PROMPT_MAX + 1_000 }) }),
		obj({ kind: lit("command"), command: CommandSelection }),
	]),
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
