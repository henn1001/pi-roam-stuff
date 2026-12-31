import { Button, ButtonLink, IconButton, Input, Menu, Popover } from "@earendil-works/elanor-react";
import {
	type Context,
	type MessagesOf,
	PI_WORKSPACE,
	type Translator,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import {
	AddIcon,
	CalendarMonthIcon,
	ConfirmSheet,
	ErrorLine,
	MoreHorizIcon,
	NotAvailable,
	type Target,
	useAction,
	useHeld,
	useHeldEach,
	useLinks,
	useMessages,
	usePageView,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection } from "@earendil-works/pi-roam/v1/web/coding";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import styles from "./automation-page.module.css";
import rail from "./automations.module.css";
import { AutomationsPageKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { AutomationOverview, type AutomationRun, type ScheduleId, type ScheduleRow } from "./own.ts";
import { automationPlugin } from "./plugin.ts";

import { everyText, isDone } from "./slots.ts";
import { DAYS, triggerFields } from "./trigger-presets.ts";
import { WorkflowSettings, workflowOutcomeLabel } from "./workflow.ts";
import { WorkflowDialog } from "./workflow-editor.tsx";

export const AutomationsView = automationPlugin.view("overview");

/** Marks the fixed route's generic Thing row so Coding only shows our header action. */
export function AutomationsRouteIcon() {
	return (
		<span className={rail.routeIcon}>
			<CalendarMonthIcon />
		</span>
	);
}

/** A single action beside New and Search. The full view hosts the schedule rows. */
export const AUTOMATIONS_SECTION: CodingRailSection = {
	slot: "header",
	part: automationPlugin.id("automations"),
	order: 3,
	component: AutomationsLink,
};

function AutomationsLink() {
	const { t } = useMessages(messages);
	const access = useHeld(AutomationOverview, {}, []);
	const pi = useWorkspace(PI_WORKSPACE, ["info"]);
	const things = useThings(PI_WORKSPACE, { kind: AutomationsPageKind, from: "here" });
	const links = useLinks();
	const page = usePageView();
	const thing = things.kind === "ready" ? things.rows[0]?.thing : undefined;
	if (access.kind !== "ready" || pi.kind !== "ready" || thing === undefined) return null;
	const target = { kind: "thing", thing, workspace: pi.held.data.info.workspace } as const;
	const selected = page.kind === "app" && page.focus?.kind === "thing" && page.focus.thing === thing;
	return (
		<ButtonLink
			className={rail.railLink}
			data-automation-nav=""
			hierarchy="tertiary"
			iconStart={<CalendarMonthIcon />}
			aria-current={selected ? "page" : undefined}
			href={links.href(target, { kind: "app", app: CodingApp })}
		>
			{t("automations")}
		</ButtonLink>
	);
}

export function AutomationsPage() {
	const hold = useHeld(AutomationOverview, {}, ["schedules", "runs"]);
	const [create, setCreate] = useState(false);
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 30_000);
		return () => clearInterval(timer);
	}, []);
	const rows = hold.kind === "ready" ? hold.held.data.schedules.rows : [];
	const runs = hold.kind === "ready" ? [...hold.held.data.runs].sort((a, b) => b.startedAt - a.startedAt) : [];
	const sessions = [...new Set([...rows, ...runs].map(({ session }) => session as unknown as WorkspaceId))];
	const names = useHeldEachSession(sessions);
	const sessionName = (session: string) => names.get(session as WorkspaceId) ?? "Session";
	const [filtersOpen, setFiltersOpen] = useState(false);
	const [tab, setTab] = useState<"Automations" | "Runs">("Automations");
	const [detail, setDetail] = useState<{ kind: "automation" | "run"; id: string }>();
	const [automationQuery, setAutomationQuery] = useState("");
	const [runsQuery, setRunsQuery] = useState("");
	const [query, setQuery] = tab === "Automations" ? [automationQuery, setAutomationQuery] : [runsQuery, setRunsQuery];
	const [state, setState] = useState("");
	const [host, setHost] = useState("");
	const [outcome, setOutcome] = useState("");
	const [schedule, setSchedule] = useState("");
	const [days, setDays] = useState("");
	const origin = useRef<HTMLElement>(null);
	const parent = useRef<string>(null);
	const restore = useRef(false);
	const heading = useRef<HTMLHeadingElement>(null);
	useEffect(() => {
		if (restore.current) {
			const id = origin.current?.dataset.detailRow;
			const button = [...document.querySelectorAll<HTMLButtonElement>("[data-detail-row]")].find(
				(item) => item.dataset.detailRow === id,
			);
			(button ?? heading.current)?.focus();
			restore.current = false;
		} else if (detail) heading.current?.focus();
	}, [detail]);
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready") return null;
	const overview = hold.held.plain;
	const done = (row: ScheduleRow) => row.workflow?.trigger.kind !== "idle" && isDone(row.nextAt);
	const group = (row: ScheduleRow) => (done(row) ? "Done" : row.paused ? "Paused" : "Active");
	const shown = rows.filter(
		(row) =>
			(!state || group(row) === state) &&
			(!host || row.host === host) &&
			(!outcome || row.outcome === outcome) &&
			[row.name, sessionName(row.session), promptText(row)].some((text) =>
				text.toLowerCase().includes(query.trim().toLowerCase()),
			),
	);
	const shownRuns = runs.filter(
		(run) =>
			(!schedule || run.schedule === schedule) &&
			(!host || run.host === host) &&
			(!outcome || run.outcome === outcome) &&
			[run.automationName, runTitle(run), run.source, sessionName(run.session)].some((text) =>
				text.toLowerCase().includes(query.trim().toLowerCase()),
			) &&
			(!days || run.startedAt >= now - Number(days) * 86_400_000),
	);
	const automation = rows.find((row) => row.schedule === detail?.id);
	const run = runs.find((row) => row.id === detail?.id);
	const siblings = run ? runs.filter((item) => item.schedule === run.schedule) : [];
	const runIndex = run ? siblings.indexOf(run) : -1;
	const changeTab = (next: typeof tab) => {
		setFiltersOpen(false);
		setTab(next);
		setHost("");
		setOutcome("");
		setDetail(undefined);
	};
	const viewRuns = (id: string) => {
		changeTab("Runs");
		setRunsQuery("");
		setSchedule(id);
		setDays("");
	};
	const back = () => {
		restore.current = true;
		setDetail(detail?.kind === "run" && parent.current ? { kind: "automation", id: parent.current } : undefined);
		parent.current = null;
	};
	const open = (kind: "automation" | "run", id: string, button?: HTMLElement) => {
		if (button) {
			origin.current = button;
			parent.current = detail?.kind === "automation" ? detail.id : null;
		}
		setDetail({ kind, id });
	};
	const filter = (
		label: string,
		value: string,
		change: (value: string) => void,
		items: readonly (readonly [string, string])[],
	) => (
		<label className={styles.field}>
			<span>{label}</span>
			<select value={value} onChange={(event) => change(event.target.value)}>
				<option value="">All</option>
				{items.map(([key, text]) => (
					<option key={key} value={key}>
						{text}
					</option>
				))}
			</select>
		</label>
	);
	const listRuns = (list: typeof runs, recent = false) => (
		<div className={styles.list} data-recent={recent || undefined}>
			<table aria-label={recent ? "Recent runs" : "Runs"}>
				<thead>
					<tr>
						<th scope="col">{recent ? "Run" : "Automation / session"}</th>
						<th scope="col">Source</th>
						<th scope="col">{recent ? "Started" : "Scheduled / actual"}</th>
						<th scope="col">Result</th>
					</tr>
				</thead>
				<tbody>
					{list.map((item) => (
						<tr key={item.id} className={styles.row}>
							<td>
								<button
									type="button"
									className={styles.title}
									data-detail-row={item.id}
									onClick={(event) => open("run", item.id, event.currentTarget)}
								>
									{recent ? runTitle(item) : item.automationName}
								</button>
								{!recent && (
									<div className={styles.hint}>
										{[runTitle(item), sessionName(item.session), item.hostLabel].filter(Boolean).join(" · ")}
									</div>
								)}
							</td>
							<td>
								<Mark tone={item.source}>{item.source}</Mark>
							</td>
							<td>
								{!recent && <div className={styles.hint}>{formatTime(item.slot)}</div>}
								{recent ? compactRunTime.format(item.startedAt) : formatTime(item.startedAt)}
							</td>
							<td>
								<Mark tone={item.outcome ?? "running"}>{runState(item)}</Mark>
							</td>
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: delegates navigation for focused buttons only.
		<div
			className={styles.screen}
			data-automation-section=""
			onKeyDown={(event) => {
				if (
					event.nativeEvent.isComposing ||
					event.defaultPrevented ||
					create ||
					(event.target instanceof Element && event.target.closest('[role="dialog"], [role="menu"]'))
				)
					return;
				if (detail && event.key === "Escape") {
					event.stopPropagation();
					back();
				} else moveRowFocus(event);
			}}
		>
			<section className={styles.page} aria-labelledby="automations-heading">
				{detail ? (
					<>
						<div className={styles.detailHead}>
							<nav className={styles.crumbs} aria-label="Breadcrumb">
								<Button
									hierarchy="tertiary"
									onClick={() => {
										parent.current = null;
										back();
									}}
								>
									{tab}
								</Button>
								{run && rows.some((row) => row.schedule === run.schedule) && (
									<>
										{" "}
										/{" "}
										<Button hierarchy="tertiary" onClick={() => open("automation", run.schedule)}>
											{run.automationName}
										</Button>
									</>
								)}
								<span>›</span>
								<span>{detail.kind === "run" && run ? runTitle(run) : automation?.name}</span>
							</nav>
							{detail.kind === "automation" && automation && (
								<AutomationActions
									row={automation}
									sessionName={sessionName(automation.session)}
									overview={overview}
									done={done(automation)}
									viewRuns={() => viewRuns(automation.schedule)}
									visible
								/>
							)}
							{detail.kind === "run" && run && (
								<div className={styles.actions}>
									<Button
										hierarchy="tertiary"
										disabled={!siblings[runIndex + 1]}
										onClick={() => open("run", siblings[runIndex + 1].id)}
									>
										← Older
									</Button>
									<Button
										hierarchy="tertiary"
										disabled={!siblings[runIndex - 1]}
										onClick={() => open("run", siblings[runIndex - 1].id)}
									>
										Newer →
									</Button>
								</div>
							)}
						</div>
						<header className={styles.detailHead}>
							<div className={styles.titleLine}>
								<Button hierarchy="tertiary" onClick={back}>
									← Back
								</Button>
								<h1 id="automations-heading" ref={heading} tabIndex={-1}>
									{detail.kind === "run"
										? run
											? runTitle(run)
											: "Run unavailable"
										: (automation?.name ?? "Automation unavailable")}
								</h1>
								{detail.kind === "automation" && automation && (
									<Mark tone={group(automation)} chip>
										{group(automation)}
									</Mark>
								)}
								{detail.kind === "run" && run && (
									<Mark tone={run.outcome ?? "running"} chip>
										{runState(run)}
									</Mark>
								)}
							</div>
						</header>
						{detail.kind === "automation" && automation && (
							<div className={styles.details}>
								<p className={styles.hint}>
									{sessionName(automation.session)} · {automation.hostLabel ?? "Unnamed host"}
								</p>
								<dl className={styles.summary}>
									<div>
										<dt>Last run</dt>
										<dd>
											{formatTime(automation.lastAt)} ·{" "}
											{automation.outcome ? workflowOutcomeLabel[automation.outcome] : "Not run"}
										</dd>
									</div>
									<div>
										<dt>Next run</dt>
										<dd>
											{group(automation) === "Active"
												? automation.reachable === false
													? "Waiting for host"
													: automation.workflow?.trigger.kind === "idle"
														? "After idle"
														: formatTime(automation.nextAt)
												: "—"}
										</dd>
									</div>
								</dl>
								<div className={styles.detailCards}>
									<div className={styles.config}>
										<section className={styles.detailCard}>
											<h2>Prompt</h2>
											<pre>{promptText(automation)}</pre>
										</section>
										<div className={styles.pair}>
											<section className={styles.detailCard}>
												<h2>Schedule</h2>
												<dl>
													<dt>Schedule</dt>
													<dd>
														{automation.workflow
															? Object.values(triggerLabel(automation.workflow.trigger)).join(" · ")
															: automation.every
																? `Every ${everyText(automation.every)}`
																: "Once"}
													</dd>
													<dt>Catch-up grace</dt>
													<dd>
														{automation.workflow?.trigger.kind === "idle"
															? "Not applicable"
															: automation.workflow?.graceMinutes === 0
																? "Off"
																: automation.workflow?.graceMinutes === undefined
																	? "Default"
																	: `${automation.workflow.graceMinutes} min`}
													</dd>
												</dl>
											</section>
											<section className={styles.detailCard}>
												<h2>Execution</h2>
												<dl>
													<dt>Session</dt>
													<dd>{sessionName(automation.session)}</dd>
													<dt>Host</dt>
													<dd>
														{automation.hostLabel ?? (automation.host ? "Unnamed host" : "Unavailable")}
														{automation.reachable === false && " · Unreachable"}
													</dd>
													<dt>Folder</dt>
													<dd>{automation.folder ?? "Unavailable"}</dd>
												</dl>
												{automation.workflow?.precheck && (
													<section>
														<h3>Precheck</h3>
														<p>Timeout: {automation.workflow.precheck.timeoutSeconds} sec</p>
														<pre>{automation.workflow.precheck.command}</pre>
													</section>
												)}
											</section>
										</div>
									</div>
									<section className={styles.detailCard}>
										<h2>Recent runs</h2>
										{runs.some((item) => item.schedule === automation.schedule) ? (
											listRuns(
												runs.filter((item) => item.schedule === automation.schedule).slice(0, 4),
												true,
											)
										) : (
											<p>No runs yet.</p>
										)}
										<Button hierarchy="tertiary" onClick={() => viewRuns(automation.schedule)}>
											All runs →
										</Button>
									</section>
								</div>
							</div>
						)}

						{detail.kind === "run" && run && (
							<RunDetail key={run.id} run={run} sessionName={sessionName(run.session)} />
						)}
					</>
				) : (
					<>
						<header className={styles.hero}>
							<div>
								<h1 id="automations-heading" ref={heading} tabIndex={-1}>
									{tab}
								</h1>
							</div>
							<Button iconStart={<AddIcon />} onClick={() => setCreate(true)}>
								New automation
							</Button>
						</header>
						<div className={styles.toolbar}>
							<nav className={styles.tabs} aria-label="Automation views">
								{(["Automations", "Runs"] as const).map((item) => (
									<Button
										key={item}
										hierarchy="tertiary"
										aria-current={item === tab ? "page" : undefined}
										onClick={() => changeTab(item)}
									>
										{item}
									</Button>
								))}
							</nav>
							<div className={styles.tools}>
								<Popover.Root open={filtersOpen} onOpenChange={setFiltersOpen}>
									<Popover.Trigger
										data-filtered={
											Boolean(host || outcome || (tab === "Automations" ? state : schedule || days)) ||
											undefined
										}
										className={styles.filterButton}
									>
										Filters
									</Popover.Trigger>
									<Popover.Portal>
										<Popover.Positioner align="end" sideOffset={6}>
											<Popover.Popup
												aria-label="Filters"
												className={styles.filters}
												data-automation-filters=""
											>
												{tab === "Automations"
													? filter(
															"State",
															state,
															setState,
															["Active", "Paused", "Done"].map((value) => [value, value]),
														)
													: filter("Automation", schedule, setSchedule, [
															...new Map([
																...runs.map((item) => [item.schedule, item.automationName] as const),
																...rows.map((row) => [row.schedule, row.name] as const),
															]),
														])}
												{filter(
													"Host",
													host,
													setHost,
													[
														...new Map(
															(tab === "Automations" ? rows : runs).flatMap((row) =>
																row.host ? [[row.host, row.hostLabel ?? "Unnamed host"] as const] : [],
															),
														),
													].sort((a, b) => a[1].localeCompare(b[1])),
												)}
												{filter(
													tab === "Automations" ? "Last result" : "Result",
													outcome,
													setOutcome,
													Object.entries(workflowOutcomeLabel),
												)}
												{tab === "Runs" &&
													filter("Time range", days, setDays, [
														["1", "Last 24 hours"],
														["7", "Last 7 days"],
														["30", "Last 30 days"],
													])}
											</Popover.Popup>
										</Popover.Positioner>
									</Popover.Portal>
								</Popover.Root>
								<Input
									id="automation-search"
									aria-label={`Search ${tab.toLowerCase()}`}
									placeholder={`Search ${tab.toLowerCase()}`}
									value={query}
									onChange={(event) => setQuery(event.target.value)}
								/>
							</div>
						</div>
						{tab === "Automations" ? (
							<>
								{shown.length > 0 && (
									<div className={styles.list}>
										<table aria-label="Automations">
											<thead>
												<tr>
													<th scope="col">Automation</th>
													<th scope="col">Schedule</th>
													<th scope="col">Next run</th>
													<th scope="col">Last result</th>
													<th scope="col" aria-label="Actions" />
												</tr>
											</thead>
											{["Active", "Paused", "Done"].map((item) => {
												const inGroup = shown.filter((row) => group(row) === item);
												return (
													inGroup.length > 0 && (
														<tbody key={item}>
															<tr className={styles.group}>
																<th scope="rowgroup" colSpan={5}>
																	<Mark tone={item}>{item}</Mark>
																</th>
															</tr>
															{inGroup.map((row) => (
																<AutomationRow
																	key={row.schedule}
																	row={row}
																	sessionName={sessionName(row.session)}
																	overview={overview}
																	done={done(row)}
																	now={now}
																	open={(button) => open("automation", row.schedule, button)}
																	viewRuns={() => viewRuns(row.schedule)}
																/>
															))}
														</tbody>
													)
												);
											})}
										</table>
									</div>
								)}
								{shown.length === 0 && (
									<p className={styles.empty}>
										{rows.length ? "No automations match these filters." : "No automations yet."}
									</p>
								)}
								{hold.held.data.schedules.more && (
									<p className={styles.hint}>Only the first schedules are shown.</p>
								)}
							</>
						) : shownRuns.length ? (
							listRuns(shownRuns)
						) : (
							<p className={styles.empty}>{runs.length ? "No runs match these filters." : "No runs yet."}</p>
						)}
					</>
				)}
			</section>
			{create && <WorkflowDialog onClose={() => setCreate(false)} />}
		</div>
	);
}

function moveRowFocus(event: KeyboardEvent) {
	if (
		!(event.target instanceof HTMLButtonElement) ||
		!event.target.dataset.detailRow ||
		!["ArrowUp", "ArrowDown"].includes(event.key)
	)
		return;
	const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("[data-detail-row]")];
	const neighbor = buttons[buttons.indexOf(event.target) + (event.key === "ArrowUp" ? -1 : 1)];
	if (neighbor) {
		event.preventDefault();
		neighbor.focus();
	}
}

function formatTime(time: number | undefined | null) {
	return time ? new Date(time).toLocaleString() : "—";
}

type Call = (args: { schedule: ScheduleId }, ctx: Context) => Promise<null>;
type OverviewCalls = Readonly<Record<"pause" | "resume" | "run" | "remove", Call>>;

type RowActions = {
	row: ScheduleRow;
	done: boolean;
	sessionName: string;
	overview: OverviewCalls;
	viewRuns: () => void;
};

function AutomationRow(props: RowActions & { now: number; open: (button: HTMLElement) => void }) {
	const { row, sessionName, done, now, open } = props;
	const { t } = useMessages(messages);
	const trigger = row.workflow
		? triggerLabel(row.workflow.trigger)
		: { label: row.every ? `Every ${everyText(row.every)}` : "Once" };
	const next =
		done || row.paused ? "—" : row.workflow?.trigger.kind === "idle" ? "After idle" : untilText(row.nextAt - now, t);
	return (
		<tr className={styles.row} data-automation-row={row.schedule} data-automation-done={done ? "" : undefined}>
			<td>
				<button
					type="button"
					className={styles.title}
					data-detail-row={row.schedule}
					onClick={(event) => open(event.currentTarget)}
				>
					{row.name}
				</button>
				<div className={styles.hint}>
					{sessionName}
					{row.host && ` · ${row.hostLabel ?? "Unnamed host"}`}
					{row.reachable === false && " · Host unreachable"}
				</div>
			</td>
			<td>
				{trigger.label}
				{trigger.detail && <div className={styles.hint}>{trigger.detail}</div>}
			</td>
			<td>
				<span data-automation-when="">{next}</span>
			</td>
			<td>
				<Mark tone={row.outcome}>{row.outcome ? workflowOutcomeLabel[row.outcome] : "Not run"}</Mark>
			</td>
			<td>
				<AutomationActions {...props} />
			</td>
		</tr>
	);
}

function AutomationActions({
	row,
	sessionName,
	done,
	overview,
	viewRuns,
	visible,
}: RowActions & { visible?: boolean }) {
	const links = useLinks();
	const action = useAction();
	const [edit, setEdit] = useState(false);
	const [remove, setRemove] = useState(false);
	const [run, setRun] = useState(false);
	const settings = useHeld(WorkflowSettings, { session: row.session }, []);
	const configure = settings.kind === "ready" ? settings.held.can.configure : undefined;
	const target: Target = { kind: "workspace", workspace: row.session as unknown as WorkspaceId };
	const toggle = () =>
		action.run((ctx) =>
			configure && row.workflow
				? configure.enable({ schedule: row.schedule, enabled: row.paused }, ctx)
				: row.paused
					? overview.resume({ schedule: row.schedule }, ctx)
					: overview.pause({ schedule: row.schedule }, ctx),
		);
	return (
		<div className={styles.actions}>
			{visible && (
				<>
					{!done && (
						<Button hierarchy="tertiary" disabled={action.pending} onClick={toggle}>
							{row.paused ? "Resume" : "Pause"}
						</Button>
					)}
					{configure && row.workflow && (
						<Button hierarchy="tertiary" onClick={() => setEdit(true)}>
							Edit
						</Button>
					)}
					<Button onClick={() => setRun(true)}>Run now…</Button>
				</>
			)}
			<Menu.Root>
				<Menu.Trigger
					render={
						<IconButton
							hierarchy="tertiary"
							aria-label={`Actions for ${row.name}`}
							data-automation-manage={row.schedule}
						/>
					}
				>
					<MoreHorizIcon />
				</Menu.Trigger>
				<Menu.Portal>
					<Menu.Positioner align="end">
						<Menu.Popup>
							{configure && row.workflow && <Menu.Item onClick={() => setEdit(true)}>Edit automation</Menu.Item>}
							{!visible && !done && (
								<Menu.Item disabled={action.pending} onClick={toggle}>
									{row.paused ? "Resume" : "Pause"}
								</Menu.Item>
							)}
							{!visible && <Menu.Item onClick={() => setRun(true)}>Run now…</Menu.Item>}
							<Menu.Item onClick={viewRuns}>View runs</Menu.Item>
							<Menu.LinkItem href={links.href(target, { kind: "app", app: CodingApp })}>
								Open session
							</Menu.LinkItem>
							<Menu.Item onClick={() => setRemove(true)}>Delete…</Menu.Item>
						</Menu.Popup>
					</Menu.Positioner>
				</Menu.Portal>
			</Menu.Root>
			<ErrorLine text={action.error} />
			{edit && row.workflow && (
				<WorkflowDialog
					edit={{ session: row.session, sessionName, schedule: row.schedule, definition: row.workflow }}
					onClose={() => setEdit(false)}
				/>
			)}
			{remove && (
				<ConfirmSheet
					title="Delete automation?"
					act="Delete automation"
					text={`“${row.name}” will no longer run. Prompts already sent are not withdrawn.`}
					onClose={() => setRemove(false)}
					onConfirm={(ctx) => overview.remove({ schedule: row.schedule }, ctx)}
				/>
			)}
			{run && (
				<ConfirmSheet
					title="Run automation now?"
					act="Run now"
					text="Sends the prompt without running the precheck. The schedule does not change."
					onClose={() => setRun(false)}
					onConfirm={(ctx) => overview.run({ schedule: row.schedule }, ctx)}
				/>
			)}
		</div>
	);
}

function promptText(row: ScheduleRow) {
	return row.workflow?.action.kind === "prompt" ? row.workflow.action.prompt : row.prompt;
}

const compactRunTime = new Intl.DateTimeFormat(undefined, {
	month: "short",
	day: "numeric",
	hour: "numeric",
	minute: "2-digit",
});

function runTitle(run: AutomationRun) {
	return `Run #${run.id.slice(-8)}`;
}

function runState(run: AutomationRun) {
	return run.outcome ? workflowOutcomeLabel[run.outcome] : "Running";
}

function Mark({ tone, chip, children }: { tone?: string; chip?: boolean; children: string }) {
	return (
		<span className={styles.mark} data-tone={tone} data-chip={chip || undefined}>
			{children}
		</span>
	);
}

function triggerLabel(trigger: NonNullable<ScheduleRow["workflow"]>["trigger"]): { label: string; detail?: string } {
	const { kind, time, day, timeZone, expression, minutes } = triggerFields(trigger);
	switch (kind) {
		case "hourly":
			return { label: "Hourly" };
		case "daily":
			return { label: `Daily at ${time}`, detail: timeZone };
		case "weekdays":
			return { label: `Weekdays at ${time}`, detail: timeZone };
		case "weekly":
			return { label: `${DAYS[Number(day)]} at ${time}`, detail: timeZone };
		case "delay":
			return { label: `Once · ${minutes} min` };
		case "interval":
			return { label: `Every ${everyText(Number(minutes))}` };
		case "idle":
			return { label: `After ${minutes} min idle`, detail: "Once per idle period" };
		case "cron":
			return { label: "Cron", detail: `${expression} · ${timeZone}` };
	}
}

function untilText(ms: number, t: Translator<typeof messages.namespace, MessagesOf<typeof messages>>): string {
	if (ms <= 0) return t("dueNow");
	const minutes = Math.ceil(ms / 60_000);
	if (minutes < 60) return t("inMinutes", minutes);
	const hours = Math.round(minutes / 60);
	if (hours < 48) return t("inHours", hours);
	return t("inDays", Math.round(hours / 24));
}

function useHeldEachSession(sessions: readonly WorkspaceId[]): Map<WorkspaceId, string> {
	const held = useHeldEach(
		Workspace,
		sessions.map((workspace) => ({ workspace })),
		["info"],
	);
	return new Map(
		held.flatMap((item) =>
			item.kind === "ready" ? [[item.held.data.info.workspace, item.held.data.info.name]] : [],
		),
	);
}

function RunDetail({ run, sessionName }: { run: AutomationRun; sessionName: string }) {
	const links = useLinks();
	const sessionTarget: Target = { kind: "workspace", workspace: run.session as unknown as WorkspaceId };
	const hold = useHeld(AutomationOverview, {}, []);
	const overview = hold.kind === "ready" ? hold.held.plain : undefined;
	const action = useAction();
	const [diagnostics, setDiagnostics] = useState<import("./workflow.ts").PrecheckDiagnostics | null>();
	return (
		<div className={styles.details}>
			<p className={styles.hint}>
				{run.automationName} · <Mark tone={run.source}>{run.source}</Mark> · {sessionName} ·{" "}
				{run.hostLabel ?? "Unnamed host"}
			</p>
			<section className={styles.detailCard}>
				<h2>Run outcome</h2>
				<p>{run.reason || runState(run)}</p>
				<dl>
					<dt>Scheduled slot</dt>
					<dd>{formatTime(run.slot)}</dd>
					<dt>Actual start</dt>
					<dd>{formatTime(run.startedAt)}</dd>
					<dt>Elapsed</dt>
					<dd>{run.endedAt ? `${((run.endedAt - run.startedAt) / 1000).toFixed(1)} sec` : "—"}</dd>
					<dt>Schedule zone</dt>
					<dd>{run.timeZone ?? "—"}</dd>
				</dl>
			</section>
			<section className={styles.detailCard}>
				<h2>Conversation</h2>
				{run.conversation ? (
					<>
						<code>{run.conversation}</code>{" "}
						<ButtonLink hierarchy="tertiary" href={links.href(sessionTarget, { kind: "app", app: CodingApp })}>
							Open session
						</ButtonLink>
					</>
				) : (
					<p>No confirmed prompt admission.</p>
				)}
			</section>
			{run.source !== "manual" && !run.reason?.toLowerCase().includes("bypass") && (
				<details className={styles.detailCard}>
					<summary>Precheck diagnostics</summary>
					{diagnostics === undefined && (
						<Button
							hierarchy="secondary"
							pending={action.pending}
							disabled={!overview}
							onClick={() =>
								overview &&
								action.run(async (ctx) => setDiagnostics(await overview.diagnostics({ run: run.id }, ctx)))
							}
						>
							Show diagnostics
						</Button>
					)}
					{diagnostics === null && <p>No precheck diagnostics available.</p>}
					{diagnostics && (
						<>
							<p>
								{diagnostics.outcome}
								{diagnostics.exitCode !== undefined && ` · Exit ${diagnostics.exitCode}`}
							</p>
							{diagnostics.stdout && (
								<>
									<h3>Output{diagnostics.stdoutTruncated && " (truncated)"}</h3>
									<pre>{diagnostics.stdout}</pre>
								</>
							)}
							{diagnostics.stderr && (
								<>
									<h3>Error output{diagnostics.stderrTruncated && " (truncated)"}</h3>
									<pre>{diagnostics.stderr}</pre>
								</>
							)}
						</>
					)}
					<ErrorLine text={action.error} />
				</details>
			)}
		</div>
	);
}
