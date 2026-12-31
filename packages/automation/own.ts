// What the automation plugin's own facets share and nobody else uses: a schedule's id and rows, the server object the
// agents' tools call (`AutomationAgents`) and the one the owner's page holds (`AutomationOverview`).

import {
	arr,
	bool,
	EpochMs,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	Server,
	SessionId,
	type Static,
	str,
	union,
} from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { automationPlugin } from "./plugin.ts";

import {
	NAME_MAX,
	PROMPT_MAX,
	PrecheckDiagnostics,
	ScheduleId,
	WorkflowDefinition,
	WorkflowOutcome,
} from "./workflow.ts";

export { ScheduleId } from "./workflow.ts";

/** The most schedules one session has. */
export const SCHEDULES_MAX = 20;

/**
 * A schedule as the store keeps it: the session it wakes, its name and task (`prompt`), its interval in minutes
 * (`ONCE`, 0: a one-off), whether it is paused, its next run's time (`NO_RUN`, 0: none, a one-off that ran and is
 * done), its last run's (0: never), how many runs it made, why its last run failed (`""`: it didn't) and when it was
 * made.
 */
export const ScheduleRow = obj({
	schedule: ScheduleId,
	session: SessionId,
	name: str(),
	prompt: str(),
	every: int(),
	paused: bool(),
	nextAt: EpochMs,
	lastAt: EpochMs,
	runs: int(),
	lastError: str(),
	madeAt: EpochMs,
	workflow: opt(WorkflowDefinition),
	outcome: opt(WorkflowOutcome),
	inFlight: opt(bool()),
	host: opt(str()),
	hostLabel: opt(str()),
	folder: opt(str()),
	reachable: opt(bool()),
});

/** A schedule as the store keeps it (see `ScheduleRow`). */
export type ScheduleRow = Static<typeof ScheduleRow>;

/**
 * A schedule as the agents see it: when it runs in words (`when`: "every 13h", "once at <time>", "ran once at <time>"),
 * its times as ISO date-times (`next` null: none, a one-off that is done; `last` null: never run), its interval as they
 * write it ("13h"; null: a one-off), whether it is a one-off that ran (`done`), its last failure (null: none).
 */
export const AgentSchedule = obj({
	schedule: ScheduleId,
	name: str(),
	prompt: str(),
	when: str(),
	every: union([str(), nul()]),
	paused: bool(),
	done: bool(),
	next: union([str(), nul()]),
	last: union([str(), nul()]),
	runs: int(),
	lastError: union([str(), nul()]),
});

/** A schedule as the agents see it (see `AgentSchedule`). */
export type AgentSchedule = Static<typeof AgentSchedule>;

/** A name as the tools take it. */
const Name = str({ min: 1, max: NAME_MAX });

/** A task as the tools take it. */
const Prompt = str({ min: 1, max: PROMPT_MAX });

/** An interval as the agents write it ("90m", "13h", "1d"; checked by the server). */
const EveryText = str({ min: 1, max: 20 });

/** An ISO date-time as the agents write it (checked by the server). */
const TimeText = str({ min: 1, max: 40 });

/** One schedule of the calling session, by id. */
const OneSchedule = obj({ schedule: ScheduleId });

/**
 * The schedules of the calling session, for its own worker alone (the agents' tools; admitted with the session):
 * `schedule` makes one (with `every` its first run at `first`, else one interval from now; without, a one-off at
 * `first`), `list` answers them, `change` sets what it is given, `pause`, `resume` and `run` (now, once, its next run
 * kept) act on one, `remove` deletes one. Another session's schedule is refused as unknown.
 */
export const AutomationAgents = automationPlugin.remote("agents", {
	version: 2,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: {
		schedule: method(obj({ name: Name, prompt: Prompt, every: opt(EveryText), first: opt(TimeText) }), AgentSchedule),
		list: method(obj({}), obj({ schedules: arr(AgentSchedule) })),
		change: method(
			obj({
				schedule: ScheduleId,
				name: opt(Name),
				prompt: opt(Prompt),
				every: opt(EveryText),
				next: opt(TimeText),
			}),
			AgentSchedule,
		),
		pause: method(OneSchedule, AgentSchedule),
		resume: method(OneSchedule, AgentSchedule),
		run: method(OneSchedule, AgentSchedule),
		remove: method(OneSchedule, nul()),
	},
});

/** The most schedules the overview lists: every one of a Pi, in practice. */
export const OVERVIEW_MAX = 500;

/** Every schedule of the Pi, the next to run first (at most `OVERVIEW_MAX`; `more`: there are others). */
export const Overview = obj({ rows: arr(ScheduleRow), more: bool() });

/** Every schedule of the Pi (see `Overview`). */
export type Overview = Static<typeof Overview>;

export const AutomationRun = obj({
	id: str(),
	schedule: ScheduleId,
	automationName: str(),
	session: SessionId,
	host: str(),
	hostLabel: opt(str()),
	revision: int(),
	source: oneOf("scheduled", "catch-up", "manual"),
	slot: opt(EpochMs),
	timeZone: opt(str()),
	startedAt: EpochMs,
	endedAt: opt(EpochMs),
	outcome: opt(WorkflowOutcome),
	reason: str(),
	conversation: opt(ConversationKey),
});
export type AutomationRun = Static<typeof AutomationRun>;
export const AutomationRuns = arr(AutomationRun);

/**
 * Every schedule of the Pi for its owners (the coding app's rail): `schedules`, live; `pause`, `resume`, `run` (now,
 * once) and `remove` one by id.
 */
export const AutomationOverview = automationPlugin.remote("overview", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { schedules: Overview, runs: AutomationRuns },
	methods: {
		diagnostics: method(obj({ run: str() }), union([PrecheckDiagnostics, nul()])),
		pause: method(OneSchedule, nul()),
		resume: method(OneSchedule, nul()),
		run: method(OneSchedule, nul()),
		remove: method(OneSchedule, nul()),
	},
});
