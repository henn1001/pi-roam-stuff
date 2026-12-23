// The schedules' store on the server (`AutomationStore`, one per Pi: empty params, so it lives as long as the server)
// and their runs. One table keeps every schedule; a live query of the earliest due ones arms one timer, and each
// schedule due runs (`runs.ts`): its task sent to its session's main conversation. The store checks no caller: a call
// names its scope (`Scope`), the agents' object the calling session, the owners' object any.
//
// A one-off needs no column of its own: its interval is `ONCE` (0, which no repeating schedule has: they run every
// 15 minutes at least), and once its slot ran its next run is `NO_RUN` (0, no time a schedule is set to): done is
// "no next run", kept out of the due queries by `nextAt > NO_RUN`. So the table stays at version 1 and the rows stored
// before one-offs existed read as they did.

import {
	and,
	bool,
	type Ctx,
	type EpochMs,
	EpochMs as EpochMsSchema,
	epochNow,
	epochOf,
	eq,
	evolveTable,
	type FacetHost,
	gt,
	int,
	invalid,
	json,
	lte,
	opt,
	or,
	type PiRoamPrincipal,
	query,
	reportError,
	SessionId,
	str,
	type Tx,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { type CommandSelection, CommandWorker } from "./command-contract.ts";
import { AutomationStore, type Scope } from "./own.server.ts";
import { OVERVIEW_MAX, SCHEDULES_MAX, type ScheduleId, type ScheduleRow } from "./own.ts";
import { automationPlugin } from "./plugin.ts";
import { type RunKind, runSchedule } from "./runs.ts";
import { afterRun, isDone, NO_RUN, nextSlot, ONCE, onceTime } from "./slots.ts";
import {
	Occurrence,
	PromptOccurrenceV1,
	PromptWorkflowV1,
	type SavedWorkflow,
	WorkflowDefinition,
	WorkflowOutcome,
} from "./workflow.ts";
import { runWorkflow } from "./workflow-runner.ts";
import { firstWorkflowSlot, followingWorkflowSlot, idleRemaining } from "./workflow-time.ts";

/** A schedule's id as a column: a column takes no bounds (the schema's are the arguments'). */
const ScheduleColumn = str<ScheduleId>();

/** One row per schedule (see `ScheduleRow`). */
const ScheduleV1 = automationPlugin.table("schedules", {
	version: 1,
	columns: {
		schedule: ScheduleColumn,
		session: SessionId,
		name: str(),
		prompt: str(),
		every: int(),
		paused: bool(),
		nextAt: EpochMsSchema,
		lastAt: EpochMsSchema,
		runs: int(),
		lastError: str(),
		madeAt: EpochMsSchema,
	},
	key: ["schedule"],
	indexes: { by_due: ["paused", "nextAt"], by_next: ["nextAt"], by_session: ["session", "madeAt"] },
});

/** Configured workflows share the reference schedule index; tool schedules have no definition. */
const SchedulesV2 = evolveTable(ScheduleV1, (table) =>
	table
		.add("workflow", opt(json(PromptWorkflowV1, { version: 1 })))
		.add("occurrence", opt(json(PromptOccurrenceV1, { version: 1 })))
		.add("outcome", opt(json(WorkflowOutcome, { version: 1 })))
		.add("idleSince", opt(EpochMsSchema))
		.add("inFlight", bool({ default: false }))
		.index("by_flight", ["inFlight", "nextAt"]),
);

// Version 1 prompt values and numeric receipts are already valid in version 2.
const Schedules = evolveTable(SchedulesV2, (table) =>
	table
		.json("workflow", json(WorkflowDefinition, { version: 2, migrate: (old) => old as WorkflowDefinition }))
		.json("occurrence", json(Occurrence, { version: 2, migrate: (old) => old as Occurrence })),
);

function commandProgress(occurrence: Occurrence | undefined): string | undefined {
	const step = occurrence?.actions[occurrence.index];
	if (occurrence === undefined || step?.kind !== "command") return undefined;
	const status = occurrence.state === "sent" ? "waiting for effect" : "dispatching";
	return `Command ${occurrence.index + 1}/${occurrence.actions.length} (${step.command.id}): ${status}`;
}

const asWorkflow = (row: ScheduleRow & { readonly occurrence?: Occurrence }): SavedWorkflow => {
	if (row.workflow === undefined) throw noSchedule(row.schedule);
	return {
		schedule: row.schedule,
		definition: row.workflow,
		enabled: !row.paused,
		nextAt: row.nextAt,
		inFlight: row.inFlight ?? false,
		outcome: row.outcome,
		message: row.lastError,
		commandProgress: commandProgress(row.occurrence),
	};
};

/** How many of the earliest due schedules the timer looks at: one more than may be running at once is never needed. */
const DUE_WINDOW = 50;

/** How many due schedules one wake runs at most; the rest at the next wake, right after. */
const DUE_PAGE = 100;

/** A timer's longest delay: `setTimeout` takes at most a signed 32-bit number of milliseconds. */
const TIMER_MAX_MS = 2 ** 31 - 1;

/** Serves `AutomationStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(AutomationStore, (_params, self) => {
		const schedules = self.table(Schedules);
		const runtime = self.registry(ServerRuntime);
		// Index `by_session`: the session fixed, then `madeAt`.
		const ofSession = (session: SessionId) =>
			query(Schedules)
				.where((row) => eq(row.session, session))
				.orderBy((row) => row.madeAt, "asc");
		// Index `by_due`: not paused and not done, the earliest first.
		const dueQuery = query(Schedules)
			.where((row) => and(eq(row.paused, false), gt(row.nextAt, epochOf(NO_RUN))))
			.orderBy((row) => row.nextAt, "asc");
		const due = self.query(schedules, dueQuery, DUE_WINDOW);
		const recovering = self.query(
			schedules,
			query(Schedules)
				.where((row) => eq(row.inFlight, true))
				.orderBy((row) => row.nextAt, "asc"),
			DUE_WINDOW,
		);
		// Index `by_next`: every schedule, the next to run first; one more than shown says there are more.
		const all = self.query(
			schedules,
			query(Schedules).orderBy((row) => row.nextAt, "asc"),
			OVERVIEW_MAX + 1,
		);
		/** The schedules running now: one runs once at a time. */
		const running = new Set<ScheduleId>();
		const timer = self.open(
			async () => ({ handle: undefined as ReturnType<typeof setTimeout> | undefined }),
			(slot) => clearTimeout(slot.handle),
		);
		/** The attempt's context, for work no call carries (a timer's wake), once live. */
		const live = new Promise<Ctx<PiRoamPrincipal>>((resolve) =>
			self.onLive(async (ctx) => {
				resolve(ctx);
				await untilAborted(ctx);
			}),
		);

		/** Arms the timer for the earliest of `rows` not running now (none: no timer). */
		const arm = (rows: readonly ScheduleRow[]) => {
			const slot = timer.value;
			clearTimeout(slot.handle);
			slot.handle = undefined;
			const interrupted = recovering.value.find((row) => !running.has(row.schedule));
			const next = interrupted ?? rows.find((row) => !running.has(row.schedule));
			if (next === undefined) return;
			const delay = interrupted ? 0 : Math.min(Math.max(next.nextAt - Date.now(), 0), TIMER_MAX_MS);
			slot.handle = setTimeout(() => void wake(), delay);
		};

		/** Runs every schedule due now that isn't running, each on its own; the timer follows the due rows again. */
		const wake = async () => {
			const ctx = await live;
			if (ctx.abortSignal?.aborted === true) return;
			const now = epochNow();
			const page = await self.tx(
				(tx) =>
					tx.page(
						schedules,
						query(Schedules).where((row) =>
							or(
								eq(row.inFlight, true),
								and(eq(row.paused, false), gt(row.nextAt, epochOf(NO_RUN)), lte(row.nextAt, now)),
							),
						),
						DUE_PAGE,
					),
				ctx,
			);
			for (const row of page.items) start(row, { kind: "slot", due: row.nextAt }, ctx);
			arm(due.value);
		};

		/** Runs `row` once (`kind`), unless it runs now; the timer is armed again when it ends. */
		const start = (
			row: ScheduleRow & { workflow?: WorkflowDefinition; occurrence?: Occurrence },
			kind: RunKind,
			ctx: Ctx<PiRoamPrincipal>,
		) => {
			if (running.has(row.schedule)) return;
			running.add(row.schedule);
			let claimedId: string | undefined;
			const attempt =
				row.workflow === undefined
					? runSchedule(row, kind, { runtime: runtime.value, ran }, ctx)
					: runWorkflow(
							row.session,
							row.occurrence?.conversation,
							runtime.value,
							{
								ready: async (evidence) => {
									if (row.workflow?.trigger.kind !== "idle" || row.occurrence !== undefined) return true;
									const { busy, idleFor } = await evidence();
									return self.tx(async (tx) => {
										const current = await tx.get(schedules, { schedule: row.schedule });
										if (
											current?.workflow?.trigger.kind !== "idle" ||
											current.paused ||
											current.nextAt !== row.nextAt
										)
											return false;
										const now = Date.now();
										const needed = idleRemaining(
											current.workflow.trigger.minutes * 60_000,
											idleFor,
											now - Math.max(current.lastAt, current.idleSince ?? current.madeAt),
										);
										if (!busy && needed <= 0) return true;
										tx.update(
											schedules,
											{ schedule: row.schedule },
											{ nextAt: epochOf(now + (busy ? 2_000 : Math.min(Math.max(needed, 100), 15_000))) },
										);
										return false;
									}, ctx);
								},
								claim: (conversation) =>
									self.tx(async (tx) => {
										const current = await tx.get(schedules, { schedule: row.schedule });
										if (current?.workflow === undefined || current.nextAt !== row.nextAt) return undefined;
										if (current.occurrence !== undefined) {
											claimedId = current.occurrence.id;
											return current.occurrence;
										}
										if (current.paused) return undefined;
										const occurrence: Occurrence = {
											id: uuidv7(),
											name: current.name,
											conversation,
											slot: current.nextAt,
											actions: current.workflow.actions,
											index: 0,
											state: "claimed",
										};
										claimedId = occurrence.id;
										tx.update(schedules, { schedule: row.schedule }, { occurrence, inFlight: true });
										return occurrence;
									}, ctx),
								write: (prior, occurrence) =>
									self.tx(async (tx) => {
										const current = (await tx.get(schedules, { schedule: row.schedule }))?.occurrence;
										if (
											current?.id !== prior.id ||
											current.index !== prior.index ||
											current.state !== prior.state
										)
											return false;
										tx.update(schedules, { schedule: row.schedule }, { occurrence });
										return true;
									}, ctx),
								settle: (outcome, lastError, remove) =>
									self.tx(async (tx) => {
										const current = await tx.get(schedules, { schedule: row.schedule });
										if (
											current?.workflow === undefined ||
											(claimedId === undefined
												? current.nextAt !== row.nextAt
												: current.occurrence?.id !== claimedId)
										)
											return;
										if (remove) {
											tx.delete(schedules, { schedule: row.schedule });
											return;
										}
										const lastAt = epochNow();
										const slot = current.occurrence?.slot ?? row.nextAt;
										const nextAt =
											current.nextAt === slot
												? epochOf(
														current.workflow.trigger.kind === "idle"
															? lastAt + (outcome === "skip" ? 15_000 : 0)
															: followingWorkflowSlot(current.workflow.trigger, slot, lastAt),
													)
												: current.nextAt;
										tx.update(
											schedules,
											{ schedule: row.schedule },
											{
												occurrence: undefined,
												inFlight: false,
												outcome,
												lastAt,
												lastError,
												runs: current.runs + 1,
												nextAt,
											},
										);
									}, ctx),
							},
							ctx,
						);
			void attempt
				.catch((error) => {
					if (!ctx.abortSignal?.aborted) reportError(`automation: workflow ${row.schedule}`, error, ctx);
				})
				.finally(() => {
					running.delete(row.schedule);
					// An attempt that ended (a reload) closed its timer: its successor arms its own.
					if (ctx.abortSignal?.aborted !== true) arm(due.value);
				});
		};

		/**
		 * Writes how run `kind` of `schedule` went (`error`: `""` for sent), at `at`: its count and times, and for a slot's
		 * run the next slot after `at` (a one-off: none, it is done), unless the schedule's next run changed meanwhile (a
		 * change, a resume). `gone`: the session is no more, the schedule goes with it.
		 */
		const ran = (
			schedule: ScheduleId,
			kind: RunKind,
			outcome: { readonly error: string; readonly gone: boolean },
			ctx: Ctx<PiRoamPrincipal>,
		) =>
			self.tx(async (tx) => {
				const row = await tx.get(schedules, { schedule });
				if (row === undefined) return;
				if (outcome.gone) {
					tx.delete(schedules, { schedule });
					return;
				}
				const at = epochNow();
				const moved = kind.kind === "slot" && row.nextAt === kind.due;
				tx.update(
					schedules,
					{ schedule },
					{
						lastAt: at,
						runs: row.runs + 1,
						lastError: outcome.error,
						...(moved ? { nextAt: epochOf(afterRun(kind.due, row.every, at)) } : {}),
					},
				);
			}, ctx);

		// Its current rows first, then each change: a schedule made, changed, paused or run moves the timer.
		self.on(due, ({ value }) => arm(value));
		self.on(recovering, () => arm(due.value));

		/** Schedule `schedule` within `scope`, in `tx`; refused as unknown outside it. */
		const inScope = async (tx: Tx, schedule: ScheduleId, scope: Scope): Promise<ScheduleRow> => {
			const row = await tx.get(schedules, { schedule });
			if (
				row === undefined ||
				row.workflow !== undefined ||
				(scope.kind === "session" && row.session !== scope.session)
			)
				throw noSchedule(schedule);
			return row;
		};

		/** Sets `fields` of schedule `schedule` within `scope`; answers the row as it is then. */
		const update = (
			schedule: ScheduleId,
			scope: Scope,
			fields: (row: ScheduleRow, now: EpochMs) => Partial<ScheduleRow>,
			ctx: Ctx<PiRoamPrincipal>,
		) =>
			self.tx(async (tx) => {
				const row = await inScope(tx, schedule, scope);
				const changed = fields(row, epochNow());
				tx.update(schedules, { schedule }, changed);
				return { ...row, ...changed };
			}, ctx);

		const configured = async (tx: Tx, schedule: ScheduleId, session: SessionId) => {
			const row = await tx.get(schedules, { schedule });
			if (row?.workflow === undefined || row.session !== session) throw noSchedule(schedule);
			return row;
		};

		return {
			all: self.derive([all], ([rows]) => ({
				rows: rows.slice(0, OVERVIEW_MAX).map(({ occurrence, ...row }) => {
					const progress = commandProgress(occurrence);
					return progress === undefined ? row : { ...row, commandProgress: progress };
				}),
				more: rows.length > OVERVIEW_MAX,
			})),
			make: ({ session, name, prompt, every, first, soonest }, ctx) =>
				self.tx(async (tx) => {
					if (every === ONCE) soonEnough(first, soonest);
					const own = await tx.page(schedules, ofSession(session), SCHEDULES_MAX);
					if (own.items.length >= SCHEDULES_MAX)
						throw invalid(
							"args",
							`automation: this session has ${SCHEDULES_MAX} schedules already, the most it may have: remove one first`,
						);
					const row = {
						schedule: uuidv7() as ScheduleId,
						session,
						name,
						prompt,
						every,
						paused: false,
						nextAt: first,
						inFlight: false,
						lastAt: epochOf(0),
						runs: 0,
						lastError: "",
						madeAt: epochNow(),
					};
					tx.put(schedules, row);
					return row;
				}, ctx),
			workflows: ({ session }, ctx) =>
				self.tx(async (tx) => {
					const { items } = await tx.page(schedules, ofSession(session), SCHEDULES_MAX);
					return items.filter((row) => row.workflow !== undefined).map(asWorkflow);
				}, ctx),
			commands: ({ session }, ctx) =>
				runtime.value.host.root(async (root) => (await root.get(CommandWorker, { session })).list({}, root), ctx),
			saveWorkflow: async ({ session, schedule, definition, confirmed }, ctx) => {
				const commands = definition.actions.flatMap((action) =>
					action.kind === "command" ? [action.command] : [],
				);
				const checks =
					commands.length === 0
						? []
						: await runtime.value.host.root(async (root) => {
								const worker = await root.get(CommandWorker, { session });
								const available = await worker.list({}, root);
								return Promise.all(
									commands.map(async (command) => {
										const description = available.find(
											({ id, version }) => id === command.id && version === command.version,
										);
										return {
											command,
											description,
											valid: description !== undefined && (await worker.validate(command, root)),
										};
									}),
								);
							}, ctx);
				return self.tx(async (tx) => {
					const prior = schedule === undefined ? undefined : await configured(tx, schedule, session);
					const previous =
						prior?.workflow?.actions.flatMap((action) => (action.kind === "command" ? [action.command] : [])) ??
						[];
					for (const { command, description, valid } of checks) {
						const index = previous.findIndex(
							(other: CommandSelection) =>
								other.id === command.id &&
								other.version === command.version &&
								other.argument === command.argument,
						);
						if (index >= 0) previous.splice(index, 1);
						if (description === undefined) {
							if (index < 0) throw invalid("args", `automation: command is unavailable: ${command.id}`);
							continue; // An unchanged action can be kept or moved while its provider is disabled.
						}
						if (!valid) throw invalid("args", `automation: invalid arguments for ${description.label}`);
						if (index < 0 && description.confirm !== undefined && !confirmed)
							throw invalid("args", `automation: confirm unattended ${description.label} before saving`);
					}
					if (schedule !== undefined && prior !== undefined) {
						const row = prior;
						const triggerChanged = JSON.stringify(row.workflow!.trigger) !== JSON.stringify(definition.trigger);
						const nextAt = epochOf(
							definition.trigger.kind === "idle"
								? Date.now()
								: triggerChanged
									? firstWorkflowSlot(definition.trigger, Date.now())
									: row.nextAt,
						);
						tx.update(
							schedules,
							{ schedule },
							{
								name: definition.name,
								workflow: definition,
								nextAt,
								idleSince:
									definition.trigger.kind === "idle"
										? row.workflow?.trigger.kind === "idle"
											? row.idleSince
											: epochNow()
										: undefined,
							},
						);
						return asWorkflow({ ...row, workflow: definition });
					}
					const { items } = await tx.page(schedules, ofSession(session), SCHEDULES_MAX);
					if (items.length >= SCHEDULES_MAX)
						throw invalid("args", "automation: remove a schedule before adding another");
					const row = {
						schedule: uuidv7() as ScheduleId,
						session,
						name: definition.name,
						workflow: definition,
						prompt: "",
						every: ONCE,
						paused: true,
						nextAt: epochOf(firstWorkflowSlot(definition.trigger, Date.now())),
						inFlight: false,
						lastAt: epochOf(0),
						runs: 0,
						lastError: "",
						madeAt: epochNow(),
					};
					tx.put(schedules, row);
					return asWorkflow(row);
				}, ctx);
			},
			enableWorkflow: ({ session, schedule, enabled }, ctx) =>
				self.tx(async (tx) => {
					const row = await configured(tx, schedule, session);
					const now = Date.now();
					const trigger = row.workflow!.trigger;
					const due = enabled && trigger.kind === "idle" ? { nextAt: epochOf(now), idleSince: epochOf(now) } : {};
					tx.update(schedules, { schedule }, { paused: !enabled, ...due });
					return asWorkflow({ ...row, paused: !enabled });
				}, ctx),
			removeWorkflow: ({ session, schedule }, ctx) =>
				self.tx(async (tx) => {
					await configured(tx, schedule, session);
					tx.delete(schedules, { schedule });
					return null;
				}, ctx),
			ofSession: ({ session }, ctx) =>
				self.tx(
					async (tx) =>
						(await tx.page(schedules, ofSession(session), SCHEDULES_MAX)).items.filter(
							(row) => row.workflow === undefined,
						),
					ctx,
				),
			change: ({ schedule, scope, name, prompt, every, next, soonest }, ctx) =>
				update(
					schedule,
					scope,
					(row, now) => {
						// A one-off staying one gets its run moved (done or not: it runs again then), no sooner than `soonest`.
						if (next !== undefined && (every ?? row.every) === ONCE) soonEnough(next, soonest);
						return {
							...(name === undefined ? {} : { name }),
							...(prompt === undefined ? {} : { prompt }),
							...(every === undefined ? {} : { every }),
							// A new interval without a new next run: the next run one new interval from now.
							...(next !== undefined
								? { nextAt: next }
								: every !== undefined
									? { nextAt: epochOf(now + every * 60_000) }
									: {}),
						};
					},
					ctx,
				),
			pause: ({ schedule, scope }, ctx) =>
				update(
					schedule,
					scope,
					(row) => {
						if (isDone(row.nextAt)) throw done(schedule, "pause");
						return { paused: true };
					},
					ctx,
				),
			// Its runs missed while paused aren't caught up: the next one is the first slot after now. A one-off whose time
			// passed meanwhile runs at once: its one run never happened.
			resume: ({ schedule, scope }, ctx) =>
				update(
					schedule,
					scope,
					(row, now) => {
						if (isDone(row.nextAt)) throw done(schedule, "resume");
						const missed = row.nextAt <= now && row.every !== ONCE;
						return {
							paused: false,
							...(missed ? { nextAt: epochOf(nextSlot(row.nextAt, row.every, now)) } : {}),
						};
					},
					ctx,
				),
			run: async ({ schedule, scope }, ctx) => {
				const row = await self.tx((tx) => inScope(tx, schedule, scope), ctx);
				// Not waited for: the agents asking run in the session it wakes, and their run must not wait on its next.
				start(row, { kind: "now", at: epochNow() }, await live);
				return row;
			},
			remove: ({ schedule, scope }, ctx) =>
				self.tx(async (tx) => {
					await inScope(tx, schedule, scope);
					tx.delete(schedules, { schedule });
					return null;
				}, ctx),
		};
	});
}

/** The refusal of a schedule the caller has no such schedule as. */
function noSchedule(schedule: ScheduleId) {
	return invalid("args", `automation: no schedule ${schedule} here (list shows this session's schedules)`);
}

/** Refuses a one-off's run at `at` before `soonest`. */
function soonEnough(at: EpochMs, soonest: EpochMs): void {
	const time = onceTime(at, soonest);
	if (time.kind === "refused") throw invalid("args", `automation: ${time.why}`);
}

/** The refusal to `verb` a one-off that is done: it runs no more by itself, so there is nothing to pause or resume. */
function done(schedule: ScheduleId, verb: "pause" | "resume") {
	return invalid(
		"args",
		`automation: can't ${verb} schedule ${schedule}: it is a one-off that ran and is done. To run it again, change ` +
			"its next run (`next`) or give it an interval (`every`); run runs it once now.",
	);
}

/** Resolves once `ctx` is aborted (the attempt ended). */
function untilAborted(ctx: Ctx<PiRoamPrincipal>): Promise<void> {
	const signal = ctx.abortSignal;
	if (signal === undefined) return new Promise(() => {});
	if (signal.aborted) return Promise.resolve();
	return new Promise((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
}
