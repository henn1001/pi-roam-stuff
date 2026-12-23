import { Button, ButtonLink, IconButton, Menu } from "@earendil-works/elanor-react";
import {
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
	useSheet,
	useThings,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection } from "@earendil-works/pi-roam/v1/web/coding";
import { useEffect, useState } from "react";
import styles from "./automations.module.css";
import { AutomationsPageKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { AutomationOverview, type ScheduleRow } from "./own.ts";
import { automationPlugin } from "./plugin.ts";
import { type OverviewCalls, ScheduleSheet } from "./schedule-sheet.tsx";
import { everyText, isDone, ONCE } from "./slots.ts";
import { DAYS, triggerFields } from "./trigger-presets.ts";
import { WorkflowSettings, workflowState } from "./workflow.ts";
import { WorkflowDialog } from "./workflow-editor.tsx";

export const AutomationsView = automationPlugin.view("overview");

/** Marks the fixed route's generic Thing row so Coding only shows our header action. */
export function AutomationsRouteIcon() {
	return (
		<span className={styles.routeIcon}>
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
			className={styles.railLink}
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
	const hold = useHeld(AutomationOverview, {}, ["schedules"]);
	const [create, setCreate] = useState(false);
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 30_000);
		return () => clearInterval(timer);
	}, []);
	const rows = hold.kind === "ready" ? hold.held.data.schedules.rows : [];
	const sessions = [...new Set(rows.map(({ session }) => session as unknown as WorkspaceId))];
	const names = useHeldEachSession(sessions);
	if (hold.kind === "unavailable") return <NotAvailable />;
	if (hold.kind === "failed") return <ErrorLine text={hold.error} />;
	if (hold.kind !== "ready") return null;
	const done = (row: ScheduleRow) =>
		row.workflow === undefined
			? isDone(row.nextAt)
			: workflowState(row.workflow.trigger, { ...row, enabled: !row.paused }, now) === "Done";
	const shown = [...rows.filter((row) => !done(row)), ...rows.filter(done)];
	return (
		<div className={styles.screen} data-automation-section="">
			<section className={styles.page} aria-labelledby="automations-heading">
				<header className={styles.hero}>
					<div>
						<h1 id="automations-heading">Automations</h1>
						<p>Schedule actions in existing sessions.</p>
					</div>
					<Button iconStart={<AddIcon />} onClick={() => setCreate(true)}>
						New automation
					</Button>
				</header>
				<div className={styles.list}>
					<table aria-label="Automations">
						<thead className={`${styles.columns} ${styles.hint}`}>
							<tr>
								<th scope="col">Automation</th>
								<th scope="col" className={styles.triggerColumn}>
									Trigger
								</th>
								<th scope="col">Status</th>
								<th scope="col" aria-label="Actions" />
							</tr>
						</thead>
						<tbody>
							{shown.map((row) => (
								<AutomationRow
									key={row.schedule}
									row={row}
									sessionName={names.get(row.session as unknown as WorkspaceId) ?? "Session"}
									overview={hold.held.plain}
									done={done(row)}
									now={now}
								/>
							))}
						</tbody>
					</table>
				</div>
				{shown.length === 0 && (
					<p className={`${styles.hint} ${styles.empty}`}>
						No automations yet. Select New automation to create one.
					</p>
				)}
				{hold.held.data.schedules.more && <ErrorLine text="More schedules than shown" />}
			</section>
			{create && <WorkflowDialog onClose={() => setCreate(false)} />}
		</div>
	);
}

function AutomationRow({
	row,
	done,
	now,
	sessionName,
	overview,
}: {
	readonly row: ScheduleRow;
	readonly done: boolean;
	readonly now: number;
	readonly sessionName: string;
	readonly overview: OverviewCalls;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const sheet = useSheet();
	const action = useAction();
	const [edit, setEdit] = useState(false);
	const [remove, setRemove] = useState(false);
	const workflow = row.workflow;
	const settings = useHeld(WorkflowSettings, workflow === undefined ? undefined : { session: row.session }, []);
	const configure = settings.kind === "ready" ? settings.held.can.configure : undefined;
	const target: Target = { kind: "workspace", workspace: row.session as unknown as WorkspaceId };
	const status =
		workflow !== undefined
			? workflowState(workflow.trigger, { ...row, enabled: !row.paused }, now)
			: done
				? t("done")
				: row.paused
					? t("paused")
					: row.every === ONCE
						? t("once", untilText(row.nextAt - now, t))
						: untilText(row.nextAt - now, t);
	const trigger =
		workflow === undefined
			? { label: row.every === ONCE ? "Once" : `Every ${everyText(row.every)}` }
			: triggerLabel(workflow.trigger);
	const open = () => {
		if (configure !== undefined) setEdit(true);
		else sheet.open("schedule");
	};
	return (
		<tr className={styles.row} data-automation-row={row.schedule} data-automation-done={done ? "" : undefined}>
			<td>
				<button type="button" className={styles.title} onClick={open}>
					{row.name}
				</button>
				<div className={styles.hint}>{sessionName}</div>
				<ErrorLine text={action.error} />
			</td>
			<td className={styles.triggerColumn}>
				{trigger.label}
				{trigger.detail && <div className={styles.hint}>{trigger.detail}</div>}
			</td>
			<td>
				<span className={styles.status} data-automation-when="" data-active={!row.paused && !done}>
					{status}
				</span>
				<div className={styles.hint}>
					{workflow !== undefined
						? (row.commandProgress ?? outcomeLabel(row.outcome))
						: row.lastError
							? "Last run: Failed"
							: row.lastAt
								? "Last run: Succeeded"
								: "Not run"}
				</div>
			</td>
			<td>
				{workflow === undefined ? (
					<IconButton
						aria-label={t("manage", row.name)}
						data-automation-manage={row.schedule}
						hierarchy="tertiary"
						onClick={open}
					>
						<MoreHorizIcon />
					</IconButton>
				) : (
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
									{configure && <Menu.Item onClick={open}>Edit automation</Menu.Item>}
									<Menu.Item onClick={() => sheet.open("schedule")}>Run details</Menu.Item>
									<Menu.LinkItem href={links.href(target, { kind: "app", app: CodingApp })}>
										{t("openSession")}
									</Menu.LinkItem>
									{configure && !done && (
										<Menu.Item
											disabled={action.pending}
											onClick={() =>
												action.run((ctx) =>
													configure.enable({ schedule: row.schedule, enabled: row.paused }, ctx),
												)
											}
										>
											{row.paused ? t("resume") : t("pause")}
										</Menu.Item>
									)}
									{configure && <Menu.Item onClick={() => setRemove(true)}>Delete…</Menu.Item>}
								</Menu.Popup>
							</Menu.Positioner>
						</Menu.Portal>
					</Menu.Root>
				)}
				{sheet.isOpen("schedule") && (
					<ScheduleSheet onClose={sheet.close} overview={overview} row={row} target={target} />
				)}
				{edit && workflow && (
					<WorkflowDialog
						edit={{ session: row.session, sessionName, schedule: row.schedule, definition: workflow }}
						onClose={() => setEdit(false)}
					/>
				)}
				{remove && configure && (
					<ConfirmSheet
						title="Delete automation?"
						act="Delete automation"
						text={`“${row.name}” will no longer run. Prompts already sent are not withdrawn.`}
						onClose={() => setRemove(false)}
						onConfirm={(ctx) => configure.remove({ schedule: row.schedule }, ctx)}
					/>
				)}
			</td>
		</tr>
	);
}

function outcomeLabel(outcome: ScheduleRow["outcome"]): string {
	return outcome === undefined
		? "Not run"
		: `Last run: ${{ success: "Succeeded", failed: "Failed", skip: "Skipped", unknown: "Unknown" }[outcome]}`;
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
			return { label: `After ${minutes} min idle` };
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
