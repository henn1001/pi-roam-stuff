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
	obj,
	opt,
	type PersonId,
	type PiRoamPrincipal,
	query,
	reportError,
	SessionId,
	sleep,
	str,
	type ThingId,
	type Tx,
	uuidv7,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { callerKey, OwnerAccess, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { MachineConnections, machineAnswer, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { SAID_MAX } from "@earendil-works/pi-roam/v1/sessions";
import { nextCron, parseCron } from "./cron.ts";
import { AutomationStore, type Scope } from "./own.server.ts";
import { AutomationRun, OVERVIEW_MAX, SCHEDULES_MAX, type ScheduleId, type ScheduleRow } from "./own.ts";
import { automationPlugin } from "./plugin.ts";
import { createPrecheckExecutor, type PrecheckTarget, precheckMachineIdentity } from "./precheck.server.ts";
import { type RunKind, taskText } from "./runs.ts";
import { isDone, NO_RUN, nextSlot, ONCE, onceTime } from "./slots.ts";
import {
	IDLE_REQUEST_PREFIX,
	Occurrence,
	Precheck,
	PrecheckDiagnostics,
	PromptWorker,
	type SavedWorkflow,
	StoredDefinition,
	StoredOccurrenceV1,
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
		.add("workflow", opt(json(StoredDefinition, { version: 1 })))
		.add("occurrence", opt(json(StoredOccurrenceV1, { version: 1 })))
		.add("outcome", opt(json(WorkflowOutcome, { version: 1 })))
		.add("idleSince", opt(EpochMsSchema))
		.add("inFlight", bool({ default: false }))
		.index("by_flight", ["inFlight", "nextAt"]),
);

/** The last eligible submission observed before claiming an idle dispatch. No value means armed for its first run. */
const SchedulesV3 = evolveTable(SchedulesV2, (table) =>
	table
		.add("idleInput", opt(int()))
		.rows((row) =>
			row.workflow?.trigger.kind === "idle" && row.lastAt !== 0 && row.lastAt >= (row.idleSince ?? row.madeAt)
				? { idleInput: 0 }
				: {},
		),
);

const Approval = obj({ owner: str(), machine: str(), folder: str(), identity: str() });
const Schedules = evolveTable(SchedulesV3, (table) =>
	table
		// V2 widens only the prompt limit; every V1 value already fits the new shape.
		.json("occurrence", json(Occurrence, { version: 2, migrate: (old) => old as Occurrence }))
		.add("revision", int({ default: 0 }))
		.add("graceMinutes", opt(int()))
		.add("precheck", opt(json(Precheck, { version: 1 })))
		.add("approval", opt(json(Approval, { version: 1 })))
		.add("targetHost", opt(str()))
		.add("targetHostLabel", opt(str()))
		.add("targetFolder", opt(str()))
		.rows((row) => (row.workflow?.action.kind === "command" ? { paused: true } : {})),
);

/** Intent and diagnostics are private; the overview reads only the public summary. */
const Ledger = automationPlugin.table("run-ledger", {
	version: 1,
	columns: {
		id: str(),
		schedule: ScheduleColumn,
		session: SessionId,
		startedAt: EpochMsSchema,
		summary: json(AutomationRun, { version: 1 }),
		phase: str(),
		folder: opt(str()),
		diagnostics: opt(json(PrecheckDiagnostics, { version: 1 })),
	},
	key: ["id"],
	indexes: { by_start: ["startedAt"], by_schedule: ["schedule", "startedAt"], by_session: ["session", "startedAt"] },
});

type StoredRow = Omit<ScheduleRow, "workflow"> & {
	targetHost?: string;
	targetHostLabel?: string;
	targetFolder?: string;
	workflow?: import("@earendil-works/pi-roam/v1").Static<typeof StoredDefinition>;
	occurrence?: Occurrence;
	revision: number;
	graceMinutes?: number;
	precheck?: Precheck;
	idleInput?: number;
	approval?: import("@earendil-works/pi-roam/v1").Static<typeof Approval>;
};

const asWorkflow = (row: StoredRow): SavedWorkflow => {
	if (row.workflow?.action.kind !== "prompt") throw noSchedule(row.schedule);
	return {
		schedule: row.schedule,
		definition: {
			...row.workflow,
			action: row.workflow.action,
			...(row.graceMinutes === undefined ? {} : { graceMinutes: row.graceMinutes }),
			...(row.precheck ? { precheck: row.precheck } : {}),
		},
		enabled: !row.paused,
		nextAt: row.nextAt,
		inFlight: row.inFlight ?? false,
		outcome: row.outcome,
		message: row.lastError,
	};
};

/** How many of the earliest due schedules the timer looks at: one more than may be running at once is never needed. */
const DUE_WINDOW = OVERVIEW_MAX + 1;

const RETENTION_MS = 30 * 86_400_000;
// Recheck against wall-clock time after sleep or a clock change, even if the timer's monotonic deadline did not move.
const CLOCK_POLL_MS = 5_000;

/** Serves `AutomationStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(AutomationStore, (_params, self) => {
		const schedules = self.table(Schedules);
		const ledger = self.table(Ledger);
		const history = self.query(
			ledger,
			query(Ledger).orderBy((run) => run.startedAt, "desc"),
			2_000,
		);
		const retryAt = new Map<ScheduleId, number>();
		const runtime = self.registry(ServerRuntime);
		const connections = self.registry(MachineConnections);
		const things = self.get(Things, {});
		const executor = createPrecheckExecutor(things, () => connections.value);
		const owner = async (actor: PersonId, ctx: Ctx<PiRoamPrincipal>) =>
			runtime.value.host.root(
				async (root) =>
					(await root.get(OwnerAccess, { callerKey: callerKey({ kind: "person", person: actor, name: "" }) }))
						.owner.value === true,
				ctx,
			);
		const location = (session: SessionId, ctx: Ctx<PiRoamPrincipal>) =>
			runtime.value.host.root(
				async (root) => {
					const loc = await (await root.get(PromptWorker, { session })).location({}, root);
					return loc
						? ({
								session: session as unknown as WorkspaceId,
								machine: loc.machine,
								folder: loc.folder,
							} satisfies PrecheckTarget)
						: null;
				},
				withAbortSignal(AbortSignal.timeout(5_000), ctx),
			);
		const reachable = async (target: PrecheckTarget, ctx: Ctx<PiRoamPrincipal>) => {
			try {
				await reachMachine(
					things,
					connections.value,
					target.session,
					target.machine,
					withAbortSignal(AbortSignal.timeout(5_000), ctx),
				);
				return true;
			} catch {
				return false;
			}
		};
		const allowed = async (actor: PersonId, target: PrecheckTarget, ctx: Ctx<PiRoamPrincipal>) =>
			(await owner(actor, ctx)) &&
			(
				await machineAnswer(things, target.session, target.machine, { kind: "person", person: actor }, ctx)
			)?.ticks?.includes("use") === true;
		const describeTarget = async (session: SessionId, actor: PersonId, ctx: Ctx<PiRoamPrincipal>) => {
			const target = await location(session, ctx);
			if (!target) return { host: "", folder: "", reachable: true, shellAllowed: false };
			const auth = await allowed(actor, target, ctx);
			const support = auth ? await executor.support(target, ctx) : undefined;
			return {
				host: target.machine,
				hostLabel: (
					await things.answerOf(
						{
							workspace: target.session,
							thing: target.machine,
							callerKey: callerKey({ kind: "person", person: actor, name: "" }),
						},
						ctx,
					)
				)?.name,
				folder: target.folder,
				reachable: support === undefined ? await reachable(target, ctx) : support !== "offline",
				shellAllowed: support === "supported",
			};
		};
		const approve = async (
			session: SessionId,
			actor: PersonId,
			precheck: Precheck | undefined,
			confirmed: boolean | undefined,
			ctx: Ctx<PiRoamPrincipal>,
		) => {
			if (!precheck) return undefined;
			if (!confirmed || !(await owner(actor, ctx)))
				throw invalid("args", "automation: owner confirmation is required for precheck");
			const target = await location(session, ctx);
			if (!target || !(await existingSessions([session], ctx)).has(session) || !(await allowed(actor, target, ctx)))
				throw invalid("args", "automation: shell authorization required on this host");
			const identity = await runtime.value.host.root((root) => precheckMachineIdentity(target, root), ctx);
			if (identity === null) throw invalid("args", "automation: cannot identify precheck host");
			const support = await executor.support(target, ctx);
			if (support !== "supported")
				throw invalid(
					"args",
					support === "offline" ? "automation: Host unavailable" : "automation: Precheck unsupported on this host",
				);
			if ((await runtime.value.host.root((root) => precheckMachineIdentity(target, root), ctx)) !== identity)
				throw invalid("args", "automation: target changed");
			return { owner: actor, machine: target.machine, folder: target.folder, identity };
		};
		const approved = async (session: SessionId, approval: StoredRow["approval"], ctx: Ctx<PiRoamPrincipal>) => {
			if (!approval) return false;
			const target = await location(session, ctx);
			return (
				!!target &&
				target.machine === approval.machine &&
				target.folder === approval.folder &&
				(await allowed(approval.owner as PersonId, target, ctx)) &&
				(await runtime.value.host.root((root) => precheckMachineIdentity(target, root), ctx)) === approval.identity
			);
		};
		const usableApproval = async (row: StoredRow, actor: PersonId, ctx: Ctx<PiRoamPrincipal>) => {
			const target = await location(row.session, ctx);
			return (
				!!target &&
				(await allowed(actor, target, ctx)) &&
				(await approved(row.session, row.approval, ctx)) &&
				(await executor.support(target, ctx)) === "supported"
			);
		};
		const executePrecheck = async (
			row: Pick<StoredRow, "session" | "approval" | "precheck">,
			check: () => Promise<boolean>,
			ctx: Ctx<PiRoamPrincipal>,
		): Promise<PrecheckDiagnostics> => {
			if (!row.approval || !row.precheck) return { outcome: "denied" };
			const { machine, folder } = row.approval;
			return executor.run(
				{ session: row.session as unknown as WorkspaceId, machine: machine as ThingId, folder },
				row.precheck,
				async () => (await approved(row.session, row.approval, ctx)) && (await check()),
				ctx,
			);
		};
		const testPrecheck = async (
			session: SessionId,
			actor: PersonId,
			precheck: Precheck,
			confirmed: boolean,
			ctx: Ctx<PiRoamPrincipal>,
		) => {
			const approval = await approve(session, actor, precheck, confirmed, ctx);
			return executePrecheck({ session, approval, precheck }, () => Promise.resolve(true), ctx);
		};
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
		const existingSessions = async (sessions: readonly SessionId[], ctx: Ctx<PiRoamPrincipal>) => {
			const workspaces = [...new Set(sessions)] as unknown as WorkspaceId[];
			const found = workspaces.length ? await things.archivedOf({ workspaces }, ctx) : [];
			return new Set(found.map((entry) => entry.workspace as unknown as SessionId));
		};
		const cleanup = async (ctx: Ctx<PiRoamPrincipal>) => {
			let after: string | undefined;
			do {
				const page = await self.tx(
					(tx) =>
						tx.page(
							ledger,
							query(Ledger).orderBy((row) => row.startedAt, "asc"),
							200,
							{ after },
						),
					ctx,
				);
				const exists = await existingSessions(
					page.items.map((row) => row.session),
					ctx,
				);
				const cutoff = Date.now() - RETENTION_MS;
				const expired = page.items.filter(
					(run) => !exists.has(run.session) || (run.phase === "settled" && run.startedAt <= cutoff),
				);
				if (expired.length)
					await self.tx(async (tx) => {
						for (const run of expired) tx.delete(ledger, { id: run.id });
					}, ctx);
				after = page.next;
			} while (after && !ctx.abortSignal?.aborted);
		};
		/** The attempt's context, for work no call carries (a timer's wake), once live. */
		const live = new Promise<Ctx<PiRoamPrincipal>>((resolve) =>
			self.onLive(async (ctx) => {
				resolve(ctx);
				while (!ctx.abortSignal?.aborted) {
					try {
						await cleanup(ctx);
					} catch (error) {
						if (!ctx.abortSignal?.aborted) reportError("automation: run retention", error, ctx);
					}
					await sleep(60_000, ctx).catch((error) => {
						if (!ctx.abortSignal?.aborted) throw error;
					});
				}
			}),
		);

		const nowDue = (row: StoredRow, now: number) =>
			(row.inFlight && (retryAt.get(row.schedule) ?? 0) <= now) ||
			(row.workflow?.action.kind !== "command" &&
				!row.paused &&
				row.nextAt > 0 &&
				row.nextAt <= now &&
				(retryAt.get(row.schedule) ?? 0) <= now);
		const arm = (rows: readonly StoredRow[]) => {
			clearTimeout(timer.value.handle);
			const next = Math.min(
				...[...recovering.value, ...rows]
					.filter((row) => !running.has(row.schedule) && (row.workflow?.action.kind !== "command" || row.inFlight))
					.map((row) => Math.max(row.inFlight ? 0 : row.nextAt, retryAt.get(row.schedule) ?? 0)),
			);
			if (Number.isFinite(next))
				timer.value.handle = setTimeout(() => void wake(), Math.min(CLOCK_POLL_MS, Math.max(0, next - Date.now())));
		};
		const wake = async () => {
			const ctx = await live;
			if (ctx.abortSignal?.aborted) return;
			for (const row of [...recovering.value, ...due.value]) {
				if (nowDue(row, Date.now()) && !running.has(row.schedule))
					start(row, { kind: "slot", due: row.nextAt }, ctx);
			}
			arm(due.value);
		};

		const start = (row: StoredRow, kind: RunKind, ctx: Ctx<PiRoamPrincipal>) => {
			if (running.has(row.schedule)) throw invalid("args", "automation: Busy");
			let manual = kind.kind === "now";
			const idle = row.workflow?.trigger.kind === "idle";
			if (row.workflow?.action.kind === "command" && !row.inFlight) return;
			if (manual && row.inFlight) throw invalid("args", "automation: Busy");
			running.add(row.schedule);
			// Tool slots retain the old request ID to deduplicate admission by the pre-ledger scheduler during upgrade.
			const id =
				row.occurrence?.id ??
				(!manual && !row.workflow
					? `automation:${row.schedule}:${row.nextAt}`
					: !manual && idle
						? `${IDLE_REQUEST_PREFIX}${uuidv7()}`
						: uuidv7());
			const startedAt = epochNow();
			let slot = manual || idle ? undefined : epochOf(row.occurrence?.slot ?? latestSlot(row, startedAt));
			const summary: AutomationRun = {
				id,
				schedule: row.schedule,
				automationName: row.name,
				session: row.session,
				revision: row.revision,
				host: row.targetHost ?? row.approval?.machine ?? "",
				...(row.targetHostLabel ? { hostLabel: row.targetHostLabel } : {}),
				source: manual
					? "manual"
					: slot !== undefined && (startedAt - slot > 1_000 || retryAt.has(row.schedule))
						? "catch-up"
						: "scheduled",
				slot,
				timeZone: row.workflow?.trigger.kind === "cron" ? row.workflow.trigger.timeZone : undefined,
				startedAt,
				reason: "",
			};
			let eligibleInput: number | undefined;
			let pinnedTarget: PrecheckTarget | null | undefined;
			let recovered:
				| { summary: AutomationRun; phase: string; diagnostics?: PrecheckDiagnostics; folder?: string }
				| undefined;
			let claimed = row.occurrence !== undefined;
			const matches = (current: StoredRow) =>
				claimed
					? current.occurrence?.id === id
					: current.revision === row.revision &&
						(manual || (row.inFlight && current.inFlight) || (!current.paused && current.nextAt === row.nextAt));
			const settle = (outcome: WorkflowOutcome, reason: string, remove?: boolean) =>
				self.tx(async (tx) => {
					const current = await tx.get(schedules, { schedule: row.schedule });
					const existing = await tx.get(ledger, { id });
					if (remove) {
						if (current) tx.delete(schedules, { schedule: row.schedule });
						const records = await tx.page(
							ledger,
							query(Ledger).where((r) => eq(r.session, row.session)),
							10_000,
						);
						for (const run of records.items) tx.delete(ledger, { id: run.id });
						return;
					}
					if (existing?.phase === "settled" || (!existing && (!current || !matches(current)))) return;
					const at = epochNow();
					retryAt.delete(row.schedule);
					const result = existing?.summary ?? summary;
					tx.put(ledger, {
						id,
						schedule: row.schedule,
						session: row.session,
						startedAt: result.startedAt,
						summary: {
							...result,
							endedAt: at,
							outcome,
							reason: manual && row.precheck ? `Precheck bypassed${reason ? ` · ${reason}` : ""}` : reason,
							conversation: outcome === "accepted" ? result.conversation : undefined,
						},
						phase: "settled",
						diagnostics: existing?.diagnostics,
						folder: existing?.folder,
					});
					const retain = async () => {
						const older = await tx.page(
							ledger,
							query(Ledger)
								.where((r) => eq(r.schedule, row.schedule))
								.orderBy((r) => r.startedAt, "desc"),
							1_000,
						);
						let retained = 0;
						for (const run of older.items)
							if (run.phase === "settled" && (++retained > 200 || at - run.startedAt > RETENTION_MS))
								tx.delete(ledger, { id: run.id });
					};
					if (!current || !matches(current)) return retain();
					const cadence = (last: number, after: number) =>
						row.workflow
							? followingWorkflowSlot(row.workflow.trigger, last, after)
							: row.every === ONCE
								? 0
								: nextSlot(last, row.every, after);
					const unchanged = current.revision === row.revision && !current.paused;
					const following = slot === undefined ? 0 : cadence(slot, slot);
					const busy =
						unchanged && !!existing && !idle && following > 0 && following > result.startedAt && following <= at;
					const busySlot = busy ? epochOf(latestSlot({ ...row, nextAt: epochOf(following) }, at)) : undefined;
					if (busySlot !== undefined) {
						const busyId = uuidv7();
						tx.put(ledger, {
							id: busyId,
							schedule: row.schedule,
							session: row.session,
							startedAt: at,
							phase: "settled",
							summary: {
								...summary,
								id: busyId,
								slot: busySlot,
								source: "scheduled",
								startedAt: at,
								endedAt: at,
								outcome: "skip",
								reason: "Busy",
							},
						});
					}
					const next =
						current.revision !== row.revision || manual
							? current.nextAt
							: idle
								? epochOf(at + (outcome === "skip" ? 15_000 : 0))
								: epochOf(cadence(busySlot ?? slot ?? row.nextAt, at));

					tx.update(
						schedules,
						{ schedule: row.schedule },
						{
							occurrence: undefined,
							inFlight: false,
							lastAt: at,
							lastError: busySlot === undefined ? reason : "Busy",
							outcome: busySlot === undefined ? outcome : "skip",
							runs: current.runs + (busySlot === undefined ? 1 : 2),
							nextAt: next,
							...(!manual && idle && current.revision === row.revision ? { idleSince: at } : {}),
						},
					);
					await retain();
				}, ctx);
			const defer = async () => {
				if (manual) return settle("failed", "Host unavailable");
				retryAt.set(row.schedule, Date.now() + 15_000);
				if (recovered) return;
				if (!claimed && !idle) return;
				await self.tx(async (tx) => {
					const current = await tx.get(schedules, { schedule: row.schedule });
					if (!current || !matches(current)) return;
					if (claimed) tx.delete(ledger, { id });
					tx.update(
						schedules,
						{ schedule: row.schedule },
						{
							occurrence: undefined,
							inFlight: false,
							...(idle ? { idleSince: epochNow(), idleInput: row.idleInput } : {}),
						},
					);
				}, ctx);
			};
			const graceReason = () => {
				if (slot === undefined || row.graceMinutes === undefined) return undefined;
				if (row.graceMinutes === 0)
					return summary.source === "catch-up" || recovered?.summary.source === "catch-up"
						? "Catch-up disabled"
						: undefined;
				return Date.now() - slot > row.graceMinutes * 60_000 ? "Grace expired" : undefined;
			};
			const attempt = (async () => {
				if (row.inFlight && !row.occurrence) {
					await settle("unknown", "Legacy occurrence interrupted");
					return;
				}
				if (row.occurrence) {
					recovered = (await self.tx((tx) => tx.get(ledger, { id }), ctx)) ?? undefined;
					manual = recovered?.summary.source === "manual";
					if (!recovered || recovered.phase === "launch" || recovered.phase === "dispatch") {
						await settle(
							"unknown",
							recovered?.phase === "launch" ? "Precheck interrupted" : "Dispatch interrupted",
						);
						return;
					}
					slot = recovered.summary.slot;
					if (
						row.workflow?.action.kind === "command" ||
						recovered.summary.revision !== row.revision ||
						(!manual && row.paused)
					) {
						await settle("skip", "Definition changed");
						return;
					}
					if (idle && !manual) {
						await settle("skip", "Idle observation interrupted");
						return;
					}
					if (recovered.phase === "checked" && recovered.diagnostics?.outcome !== "pass") {
						const outcome = recovered.diagnostics?.outcome;
						await settle(outcome === "unknown" ? "unknown" : "skip", `Precheck · ${outcome ?? "not recorded"}`);
						return;
					}
				}
				return runWorkflow(
					row.session,
					runtime.value,
					{
						ready: async (evidence) => {
							pinnedTarget = await location(row.session, ctx);
							if (pinnedTarget) {
								summary.host = pinnedTarget.machine;
								const name = await things.nameOf({ thing: pinnedTarget.machine }, ctx);
								if (name) summary.hostLabel = name;
							}
							if (pinnedTarget && !(await reachable(pinnedTarget, ctx))) {
								await defer();
								return false;
							}
							if (
								row.targetHost &&
								(pinnedTarget?.machine !== row.targetHost || pinnedTarget?.folder !== row.targetFolder)
							) {
								await settle("skip", "Target changed; review definition");
								return false;
							}
							if (
								recovered &&
								((pinnedTarget?.machine ?? "") !== recovered.summary.host ||
									pinnedTarget?.folder !== recovered.folder)
							) {
								await settle("skip", "Pinned target changed");
								return false;
							}
							if (!idle || manual) return true;
							if (retryAt.has(row.schedule)) {
								retryAt.delete(row.schedule);
								await self.tx(async (tx) => {
									const current = await tx.get(schedules, { schedule: row.schedule });
									if (current && matches(current))
										tx.update(
											schedules,
											{ schedule: row.schedule },
											{ idleSince: epochNow(), nextAt: epochOf(Date.now() + 15_000) },
										);
								}, ctx);
								return false;
							}
							const { busy, idleFor, mainInput } = await evidence();
							return self.tx(async (tx) => {
								const current = await tx.get(schedules, { schedule: row.schedule });
								if (!current || current.workflow?.trigger.kind !== "idle" || !matches(current)) return false;
								const now = Date.now();
								const needed = idleRemaining(
									current.workflow.trigger.minutes * 60_000,
									idleFor,
									now - (current.idleSince ?? current.madeAt),
								);
								const armed = current.idleInput === undefined || mainInput > current.idleInput;
								if (armed && !busy && needed <= 0) {
									eligibleInput = mainInput;
									return true;
								}
								const delay = !armed ? 15_000 : busy ? 2_000 : Math.min(Math.max(needed, 100), 15_000);
								tx.update(schedules, { schedule: row.schedule }, { nextAt: epochOf(now + delay) });
								return false;
							}, ctx);
						},
						claim: async (conversation) => {
							const expired = graceReason();
							if (expired) {
								await settle("skip", expired);
								return undefined;
							}
							if (recovered && row.occurrence) {
								if (conversation === row.occurrence.conversation) return row.occurrence;
								await settle("skip", "Pinned main conversation changed");
								return undefined;
							}
							const occurrence = await self.tx(async (tx) => {
								const current = await tx.get(schedules, { schedule: row.schedule });
								if (
									!current ||
									!matches(current) ||
									current.inFlight ||
									current.workflow?.action.kind === "command"
								)
									return undefined;
								const action = current.workflow?.action ?? {
									kind: "prompt" as const,
									prompt: taskText({ ...current, workflow: undefined }).slice(0, SAID_MAX),
								};
								const occurrence: Occurrence = {
									id,
									conversation,
									slot: slot ?? row.nextAt,
									action,
									name: `${current.workflow ? "Workflow" : "Schedule"}: ${current.name}`,
								};
								tx.put(ledger, {
									id,
									schedule: row.schedule,
									session: row.session,
									startedAt,
									summary: { ...summary, conversation },
									phase: "claimed",
									folder: pinnedTarget?.folder,
								});
								tx.update(
									schedules,
									{ schedule: row.schedule },
									{
										occurrence,
										inFlight: true,
										...(!manual && idle ? { idleInput: eligibleInput, idleSince: startedAt } : {}),
									},
								);
								return occurrence;
							}, ctx);
							claimed = occurrence !== undefined;
							return occurrence;
						},
						defer,
						settle,
						dispatch: async () => {
							const mark = (phase: string, diagnostics?: PrecheckDiagnostics) =>
								self.tx(async (tx) => {
									const current = await tx.get(schedules, { schedule: row.schedule });
									const entry = await tx.get(ledger, { id });
									if (
										!entry ||
										!current ||
										!matches(current) ||
										current.revision !== row.revision ||
										(!manual && current.paused)
									)
										return false;
									tx.put(ledger, { ...entry, phase, diagnostics: diagnostics ?? entry.diagnostics });
									return true;
								}, ctx);
							if (!manual && row.precheck && recovered?.phase !== "checked") {
								if (!(await mark("launch"))) {
									await settle("skip", "Definition changed");
									return false;
								}
								const result = await executePrecheck(row, () => mark("launch"), ctx);
								if (result.outcome === "offline") {
									await defer();
									return false;
								}
								if (!(await mark("checked", result))) {
									await settle("skip", "Definition changed");
									return false;
								}
								if (result.outcome !== "pass") {
									await settle(
										result.outcome === "unknown" ? "unknown" : "skip",
										`Precheck · ${result.outcome}`,
									);
									return false;
								}
							}
							const target = await location(row.session, ctx);
							if (target?.machine !== pinnedTarget?.machine || target?.folder !== pinnedTarget?.folder) {
								await settle("skip", "Target changed");
								return false;
							}
							if (
								manual &&
								row.approval &&
								(!target ||
									(await runtime.value.host.root((root) => precheckMachineIdentity(target, root), ctx)) !==
										row.approval.identity)
							) {
								await settle("skip", "Target changed");
								return false;
							}
							if (!manual && row.precheck && !(await approved(row.session, row.approval, ctx))) {
								await settle("skip", "Precheck approval or target changed");
								return false;
							}
							const expired = recovered ? graceReason() : undefined;
							if (expired) {
								await settle("skip", expired);
								return false;
							}
							if (await mark("dispatch")) return true;
							await settle("skip", "Definition changed");
							return false;
						},
					},
					ctx,
				);
			})();
			void attempt
				.catch((error) => {
					if (!ctx.abortSignal?.aborted) reportError(`automation: workflow ${row.schedule}`, error, ctx);
				})
				.finally(() => {
					running.delete(row.schedule);
					if (!ctx.abortSignal?.aborted) arm(due.value);
				});
		};

		// Its current rows first, then each change: a schedule made, changed, paused or run moves the timer.
		self.on(due, ({ value }) => arm(value));
		self.on(recovering, () => arm(due.value));

		/** Schedule `schedule` within `scope`, in `tx`; refused as unknown outside it. */
		const inScope = async (tx: Tx, schedule: ScheduleId, scope: Scope): Promise<StoredRow> => {
			const row = await tx.get(schedules, { schedule });
			if (
				row === undefined ||
				row.workflow?.action.kind === "command" ||
				(scope.kind === "session" && (row.session !== scope.session || row.workflow !== undefined))
			)
				throw noSchedule(schedule);
			return row;
		};

		/** Sets `fields` of schedule `schedule` within `scope`; answers the row as it is then. */
		const update = (
			schedule: ScheduleId,
			scope: Scope,
			fields: (row: StoredRow, now: EpochMs) => Partial<StoredRow>,
			ctx: Ctx<PiRoamPrincipal>,
		) =>
			self.tx(async (tx) => {
				const row = await inScope(tx, schedule, scope);
				const changed = { ...fields(row, epochNow()), revision: row.revision + 1 };
				tx.update(schedules, { schedule }, changed);
				return { ...row, ...changed, workflow: undefined };
			}, ctx);

		const configured = async (tx: Tx, schedule: ScheduleId, session: SessionId) => {
			const row = await tx.get(schedules, { schedule });
			if (row?.workflow?.action.kind !== "prompt" || row.session !== session) throw noSchedule(schedule);
			return row;
		};

		return {
			all: self.derive([all, connections], ([rows, machines]) => ({
				rows: rows
					.filter((row) => row.workflow?.action.kind !== "command")
					.slice(0, OVERVIEW_MAX)
					.map(
						({
							workflow,
							occurrence: _occurrence,
							approval: _approval,
							precheck,
							graceMinutes,
							targetHost,
							targetHostLabel,
							targetFolder,
							idleSince: _idleSince,
							idleInput: _idleInput,
							...row
						}) => ({
							...row,
							...(workflow
								? { workflow: asWorkflow({ ...row, workflow, precheck, graceMinutes }).definition }
								: {}),
							...(targetHost
								? { host: targetHost, reachable: machines.status(targetHost as MachineId) !== "unavailable" }
								: {}),
							...(targetFolder ? { folder: targetFolder } : {}),
							...(targetHostLabel ? { hostLabel: targetHostLabel } : {}),
						}),
					),
				more: rows.length > OVERVIEW_MAX,
			})),
			runs: self.derive([history], ([rows]) =>
				rows
					.filter((row) => Date.now() - row.startedAt <= RETENTION_MS)
					.map((row) =>
						row.phase === "settled"
							? row.summary
							: (({ conversation: _conversation, ...summary }) => summary)(row.summary),
					),
			),
			diagnostics: async ({ run }, ctx) => {
				const entry = await self.tx((tx) => tx.get(ledger, { id: run }), ctx);
				if (!entry || !entry.diagnostics || Date.now() - entry.startedAt > RETENTION_MS) return null;
				return (await existingSessions([entry.session], ctx)).has(entry.session) ? entry.diagnostics : null;
			},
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
						revision: 0,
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
					return items.filter((row) => row.workflow?.action.kind === "prompt").map(asWorkflow);
				}, ctx),
			target: ({ session, actor }, ctx) => describeTarget(session, actor, ctx),
			testPrecheck: ({ session, actor, precheck, confirmed }, ctx) =>
				testPrecheck(session, actor, precheck, confirmed, ctx),
			saveWorkflow: async ({ session, actor, schedule, definition, confirmed }, ctx) => {
				const { precheck, graceMinutes: minutes, ...workflow } = definition;
				const graceMinutes =
					definition.trigger.kind === "idle" ? undefined : (minutes ?? (schedule === undefined ? 720 : undefined));
				const approval = await approve(session, actor, precheck, confirmed, ctx);
				const target = approval ?? (await location(session, ctx));
				const targetHost = target?.machine;
				const targetHostLabel = targetHost
					? ((await things.nameOf({ thing: targetHost as ThingId }, ctx)) ?? undefined)
					: undefined;
				const targetFolder = target?.folder;
				return self.tx(async (tx) => {
					const prior = schedule === undefined ? undefined : await configured(tx, schedule, session);
					if (prior?.precheck && !approval && !(await owner(actor, ctx)))
						throw invalid("args", "automation: owner required to change precheck");
					if (schedule !== undefined && prior !== undefined) {
						const row = prior;
						const triggerChanged = JSON.stringify(row.workflow!.trigger) !== JSON.stringify(definition.trigger);
						const nextAt = epochOf(
							definition.trigger.kind === "idle"
								? Date.now()
								: triggerChanged ||
										(definition.trigger.kind === "delay" && row.paused && row.nextAt <= Date.now())
									? firstWorkflowSlot(definition.trigger, Date.now())
									: row.nextAt,
						);
						tx.update(
							schedules,
							{ schedule },
							{
								name: definition.name,
								revision: row.revision + 1,
								workflow,
								precheck,
								graceMinutes,
								approval,
								targetHost,
								targetHostLabel,
								targetFolder,
								nextAt,
								idleInput: definition.trigger.kind === "idle" ? row.idleInput : undefined,
								idleSince:
									definition.trigger.kind === "idle"
										? row.workflow?.trigger.kind === "idle"
											? row.idleSince
											: epochNow()
										: undefined,
							},
						);
						return asWorkflow({ ...row, workflow, precheck, graceMinutes, approval, nextAt });
					}
					const { items } = await tx.page(schedules, ofSession(session), SCHEDULES_MAX);
					if (items.length >= SCHEDULES_MAX)
						throw invalid("args", "automation: remove a schedule before adding another");
					const row = {
						schedule: uuidv7() as ScheduleId,
						session,
						name: definition.name,
						workflow,
						precheck,
						graceMinutes,
						approval,
						targetHost,
						targetHostLabel,
						targetFolder,
						prompt: "",
						every: ONCE,
						paused: true,
						nextAt: epochOf(firstWorkflowSlot(definition.trigger, Date.now())),
						inFlight: false,
						revision: 0,
						lastAt: epochOf(0),
						runs: 0,
						lastError: "",
						madeAt: epochNow(),
					};
					tx.put(schedules, row);
					return asWorkflow(row);
				}, ctx);
			},
			enableWorkflow: async ({ session, schedule, enabled, actor }, ctx) => {
				const prior = await self.tx((tx) => configured(tx, schedule, session), ctx);
				if (prior.precheck && (!actor || !(await owner(actor, ctx))))
					throw invalid("args", "automation: owner required to change precheck state");
				if (enabled && prior.precheck) {
					if (!actor || !(await usableApproval(prior, actor, ctx)))
						throw invalid("args", "automation: review precheck approval before enabling");
				}
				return self.tx(async (tx) => {
					const row = await configured(tx, schedule, session);
					if (row.revision !== prior.revision) throw invalid("args", "automation: definition changed");
					const fields = enabled ? resumeFields(row, Date.now()) : { paused: true };
					tx.update(schedules, { schedule }, { ...fields, revision: row.revision + 1 });
					return asWorkflow({ ...row, ...fields });
				}, ctx);
			},
			removeWorkflow: ({ session, schedule, actor }, ctx) =>
				self.tx(async (tx) => {
					const row = await configured(tx, schedule, session);
					if (row.precheck && !(await owner(actor, ctx)))
						throw invalid("args", "automation: owner required to delete a precheck");
					tx.delete(schedules, { schedule });
					return null;
				}, ctx),
			ofSession: ({ session }, ctx) =>
				self.tx(
					async (tx) =>
						(await tx.page(schedules, ofSession(session), SCHEDULES_MAX)).items
							.filter((row) => row.workflow === undefined)
							.map((row) => ({ ...row, workflow: undefined })),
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
			resume: async ({ schedule, scope, actor }, ctx) => {
				const prior = await self.tx((tx) => inScope(tx, schedule, scope), ctx);
				if (prior.precheck && (!actor || !(await usableApproval(prior, actor, ctx))))
					throw invalid("args", "automation: review precheck approval before enabling");
				return update(
					schedule,
					scope,
					(row, now) => {
						if (row.revision !== prior.revision) throw invalid("args", "automation: definition changed");
						return resumeFields(row, now);
					},
					ctx,
				);
			},
			run: async ({ schedule, scope }, ctx) => {
				const row = await self.tx((tx) => inScope(tx, schedule, scope), ctx);
				// Not waited for: the agents asking run in the session it wakes, and their run must not wait on its next.
				if (running.has(schedule) || row.inFlight) throw invalid("args", "automation: Busy");
				const target = await location(row.session, ctx).catch(() => {
					throw invalid("args", "automation: Host unavailable");
				});
				if (row.targetHost && (target?.machine !== row.targetHost || target?.folder !== row.targetFolder))
					throw invalid("args", "automation: target changed");
				if (target && !(await reachable(target, ctx))) throw invalid("args", "automation: Host unavailable");
				if (
					row.approval &&
					(!target ||
						target.machine !== row.approval.machine ||
						target.folder !== row.approval.folder ||
						(await runtime.value.host.root((root) => precheckMachineIdentity(target, root), ctx)) !==
							row.approval.identity)
				)
					throw invalid("args", "automation: target changed");
				start(row, { kind: "now", at: epochNow() }, await live);
				return { ...row, workflow: undefined };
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

function latestSlot(row: StoredRow, now: number): number {
	const trigger = row.workflow?.trigger;
	if (trigger?.kind === "cron") {
		const cron = parseCron(trigger.expression, trigger.timeZone);
		// Find the last occurrence using monotonic nextCron rather than walking an outage backlog.
		let low: number = row.nextAt,
			high = now;
		while (low < high) {
			const mid = Math.ceil((low + high) / 2);
			if (nextCron(cron, mid - 1) <= now) low = mid;
			else high = mid - 1;
		}
		return low;
	}
	const every = trigger?.kind === "interval" ? trigger.minutes : row.every;
	return every > 0
		? row.nextAt + Math.floor(Math.max(0, now - row.nextAt) / (every * 60_000)) * every * 60_000
		: row.nextAt;
}

function resumeFields(row: StoredRow, now: number): { paused: boolean; nextAt?: EpochMs; idleSince?: EpochMs } {
	const trigger = row.workflow?.trigger;
	if (trigger?.kind === "idle") return { paused: false, nextAt: epochOf(now), idleSince: epochOf(now) };
	if (isDone(row.nextAt)) throw done(row.schedule, "resume");
	if (!row.paused || row.nextAt > now) return { paused: false };
	if (trigger?.kind === "delay") throw invalid("args", "automation: set a new time to resume this one-shot");
	if (!trigger && row.every === ONCE) return { paused: false }; // Legacy tool API.
	return {
		paused: false,
		nextAt: epochOf(trigger ? followingWorkflowSlot(trigger, row.nextAt, now) : nextSlot(row.nextAt, row.every, now)),
	};
}
