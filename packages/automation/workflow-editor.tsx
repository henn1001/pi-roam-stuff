import { Button, IconButton, Input, Modal, TextArea } from "@earendil-works/elanor-react";
import { PI_WORKSPACE, type SessionId, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CloseIcon, ErrorLine, useAction, useHeld, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useId, useRef, useState } from "react";
import styles from "./automations.module.css";
import type { CommandDescription, CommandSelection } from "./command-contract.ts";
import { AutomationSessions } from "./contract.ts";
import {
	DAYS,
	isCalendar,
	TRIGGER_OPTIONS,
	type TriggerOption,
	triggerFields,
	workflowTrigger,
} from "./trigger-presets.ts";
import {
	NAME_MAX,
	PROMPT_MAX,
	type ScheduleId,
	type WorkflowAction,
	type WorkflowDefinition,
	WorkflowSettings,
} from "./workflow.ts";

export type EditWorkflow = {
	readonly session: SessionId;
	readonly sessionName: string;
	readonly schedule?: ScheduleId;
	readonly definition?: WorkflowDefinition;
};

/** A fixed session for edits and session Settings; a picker for new workflows from the overview. */
export function WorkflowDialog({
	edit,
	onClose,
	onSave,
}: {
	readonly edit?: EditWorkflow;
	readonly onClose: () => void;
	readonly onSave?: () => void;
}) {
	const [session, setSession] = useState<SessionId | undefined>(edit?.session);
	const held = useHeld(WorkflowSettings, session === undefined ? undefined : { session }, []);
	const configure = held.kind === "ready" ? held.held.can.configure : undefined;
	const action = useAction(held.kind === "ready" ? held.held : undefined);
	const discovery = useAction(held.kind === "ready" ? held.held : undefined);
	const discover = discovery.run;
	const [catalog, setCatalog] = useState<{ session: SessionId; commands: readonly CommandDescription[] }>();
	const [confirmed, setConfirmed] = useState(false);
	useEffect(() => {
		if (configure === undefined || session === undefined) return;
		let active = true;
		void discover(async (ctx) => {
			const commands = await configure.commands({}, ctx);
			if (active) setCatalog({ session, commands });
		});
		return () => {
			active = false;
		};
	}, [configure, discover, session]);
	const commands = catalog?.session === session ? (catalog?.commands ?? []) : [];
	const commandKey = ({ id, version }: Pick<CommandSelection, "id" | "version">) => `${id}@${version}`;
	const describe = (command: CommandSelection) => commands.find((item) => commandKey(item) === commandKey(command));
	const [name, setName] = useState(edit?.definition?.name ?? "");
	const [trigger, setTrigger] = useState(() => {
		const fields = triggerFields(edit?.definition?.trigger ?? { kind: "delay", minutes: 10 });
		if (edit?.definition === undefined) fields.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		return fields;
	});
	const [selected, setSelected] = useState<WorkflowAction>(edit?.definition?.action ?? { kind: "prompt", prompt: "" });
	const select = (item: WorkflowAction) => {
		setConfirmed(false);
		setSelected(item);
	};
	const firstField = useRef<HTMLInputElement>(null);
	const fieldPrefix = useId();
	const editing = edit?.schedule !== undefined;
	const calendar = isCalendar(trigger.kind);
	const duration = trigger.kind === "delay" || trigger.kind === "interval" || trigger.kind === "idle";
	const minimum = trigger.kind === "interval" ? 15 : 1;
	const validTrigger = duration
		? /^\d+$/.test(trigger.minutes) && Number(trigger.minutes) >= minimum && Number(trigger.minutes) <= 525_600
		: trigger.kind === "cron"
			? !!trigger.expression.trim() && !!trigger.timeZone.trim()
			: !calendar || (!!trigger.time && !!trigger.timeZone.trim());
	const old = edit?.definition?.action;
	const command = selected.kind === "command" ? selected.command : undefined;
	const description = command === undefined ? undefined : describe(command);
	const unchanged =
		command !== undefined &&
		old?.kind === "command" &&
		commandKey(old.command) === commandKey(command) &&
		old.command.argument === command.argument;
	const confirmation = unchanged ? undefined : description?.confirm;
	const valid =
		(confirmation === undefined || confirmed) &&
		configure !== undefined &&
		name.trim() !== "" &&
		(selected.kind === "command" || selected.prompt.trim() !== "") &&
		validTrigger;
	const close = () => {
		if (!action.pending) onClose();
	};
	return (
		<Modal.Root
			open
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<Modal.Portal>
				<Modal.Backdrop variant="blur" />
				<Modal.Viewport>
					<Modal.Popup className={styles.dialog} data-automation-editor="" initialFocus={firstField}>
						<form
							className={styles.form}
							onSubmit={(event) => {
								event.preventDefault();
								if (!valid || action.pending) return;
								void action.run(async (ctx) => {
									await configure.save(
										{
											schedule: edit?.schedule,
											confirmed,
											definition: {
												name: name.trim(),
												trigger: workflowTrigger(trigger, edit?.definition?.trigger),
												action: selected,
											},
										},
										ctx,
									);
									onSave?.();
									onClose();
								});
							}}
						>
							<header className={styles.dialogHead}>
								<div>
									<Modal.Title>{editing ? "Edit automation" : "New automation"}</Modal.Title>
									<Modal.Description>The action runs in the selected session.</Modal.Description>
								</div>
								<IconButton
									aria-label="Close"
									type="button"
									hierarchy="tertiary"
									disabled={action.pending}
									onClick={close}
								>
									<CloseIcon />
								</IconButton>
							</header>
							<div className={styles.dialogBody}>
								<fieldset className={styles.fields} disabled={action.pending}>
									<label className={styles.field} htmlFor={`${fieldPrefix}-name`}>
										<span>Name</span>
										<Input
											id={`${fieldPrefix}-name`}
											ref={firstField}
											required
											maxLength={NAME_MAX}
											value={name}
											onChange={(event) => setName(event.target.value)}
											placeholder="e.g. Morning release check"
										/>
									</label>
									{edit === undefined ? (
										<SessionPicker session={session} setSession={setSession} />
									) : (
										<label className={styles.field} htmlFor={`${fieldPrefix}-session`}>
											<span>Session</span>
											<Input id={`${fieldPrefix}-session`} value={edit.sessionName} disabled />
										</label>
									)}
									{held.kind === "failed" ? (
										<ErrorLine text={held.error} />
									) : session !== undefined && held.kind !== "loading" && configure === undefined ? (
										<ErrorLine text="Configure access is required for this session." />
									) : null}
									<div className={styles.field}>
										<label className={styles.field}>
											<span>Action</span>
											<select
												value={command === undefined ? "prompt" : commandKey(command)}
												onChange={(event) => {
													const key = event.target.value;
													if (key === "prompt") select({ kind: "prompt", prompt: "" });
													else {
														const item = commands.find((item) => commandKey(item) === key);
														if (item)
															select({
																kind: "command",
																command: { id: item.id, version: item.version },
															});
													}
												}}
											>
												<option value="prompt">Send prompt</option>
												{command !== undefined && description === undefined && (
													<option value={commandKey(command)}>{command.id} (unavailable)</option>
												)}
												{commands.map((item) => (
													<option key={commandKey(item)} value={commandKey(item)}>
														{item.label}
													</option>
												))}
											</select>
										</label>
										{selected.kind === "prompt" && (
											<TextArea
												aria-label="Prompt"
												required
												maxLength={PROMPT_MAX}
												value={selected.prompt}
												onChange={(event) => select({ kind: "prompt", prompt: event.target.value })}
												placeholder="What should the agent do?"
											/>
										)}
										{command !== undefined && description?.argument && (
											<label className={styles.field} htmlFor={`${fieldPrefix}-argument`}>
												<span>{description.argument.label}</span>
												<TextArea
													id={`${fieldPrefix}-argument`}
													value={command.argument ?? ""}
													maxLength={description.argument.max}
													onChange={(event) =>
														select({
															kind: "command",
															command: { ...command, argument: event.target.value || undefined },
														})
													}
												/>
											</label>
										)}
									</div>
									<section className={styles.triggers} aria-labelledby={`${fieldPrefix}-when`}>
										<h3 id={`${fieldPrefix}-when`}>When to run</h3>
										<div className={styles.pair}>
											<label className={styles.field}>
												<span>Trigger</span>
												<select
													value={trigger.kind}
													onChange={(event) => {
														const kind = event.target.value as TriggerOption;
														setTrigger({ ...trigger, kind, minutes: kind === "delay" ? "10" : "30" });
													}}
												>
													<optgroup label="Presets">
														{TRIGGER_OPTIONS.slice(0, 4).map(([kind, label]) => (
															<option key={kind} value={kind}>
																{label}
															</option>
														))}
													</optgroup>
													<optgroup label="Other triggers">
														{TRIGGER_OPTIONS.slice(4).map(([kind, label]) => (
															<option key={kind} value={kind}>
																{label}
															</option>
														))}
													</optgroup>
												</select>
											</label>
											{duration && (
												<label className={styles.field}>
													<span>Minutes</span>
													<input
														type="number"
														required
														min={minimum}
														max={525600}
														value={trigger.minutes}
														onChange={(event) => setTrigger({ ...trigger, minutes: event.target.value })}
													/>
												</label>
											)}
											{calendar && (
												<label className={styles.field}>
													<span>Time</span>
													<input
														type="time"
														required
														value={trigger.time}
														onChange={(event) => setTrigger({ ...trigger, time: event.target.value })}
													/>
												</label>
											)}
											{trigger.kind === "cron" && (
												<label className={styles.field} htmlFor={`${fieldPrefix}-cron`}>
													<span>Cron expression</span>
													<Input
														id={`${fieldPrefix}-cron`}
														required
														maxLength={200}
														value={trigger.expression}
														onChange={(event) =>
															setTrigger({ ...trigger, expression: event.target.value })
														}
														placeholder="0 9 * * 1-5"
													/>
												</label>
											)}
										</div>
										{(calendar || trigger.kind === "cron") && (
											<div className={styles.pair}>
												{trigger.kind === "weekly" && (
													<label className={styles.field}>
														<span>Day of week</span>
														<select
															value={trigger.day}
															onChange={(event) => setTrigger({ ...trigger, day: event.target.value })}
														>
															{[1, 2, 3, 4, 5, 6, 0].map((day) => (
																<option key={day} value={day}>
																	{DAYS[day]}
																</option>
															))}
														</select>
													</label>
												)}
												<label className={styles.field} htmlFor={`${fieldPrefix}-zone`}>
													<span>Time zone</span>
													<Input
														id={`${fieldPrefix}-zone`}
														required
														maxLength={100}
														value={trigger.timeZone}
														onChange={(event) => setTrigger({ ...trigger, timeZone: event.target.value })}
														placeholder="Europe/Vienna"
													/>
												</label>
											</div>
										)}
										<p className={styles.hint}>{TRIGGER_HINTS[trigger.kind]}</p>
									</section>
									{confirmation !== undefined && (
										<label>
											<input
												type="checkbox"
												checked={confirmed}
												onChange={(event) => setConfirmed(event.target.checked)}
											/>
											{confirmation}
										</label>
									)}
									<ErrorLine text={action.error ?? discovery.error} />
								</fieldset>
							</div>
							<footer className={styles.dialogFoot}>
								{!editing && <p className={styles.hint}>New automations start paused.</p>}
								<div className={styles.footerButtons}>
									<Button type="button" hierarchy="secondary" disabled={action.pending} onClick={close}>
										Cancel
									</Button>
									<Button type="submit" disabled={!valid} pending={action.pending}>
										{editing ? "Save changes" : "Create automation"}
									</Button>
								</div>
							</footer>
						</form>
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}

const TRIGGER_HINTS: Record<TriggerOption, string> = {
	hourly: "Runs every 60 minutes.",
	daily: "Runs every day at the selected local time.",
	weekdays: "Runs Monday through Friday at the selected local time.",
	weekly: "Runs once a week on the selected day.",
	delay: "Runs once after the configured delay.",
	interval: "Runs at regular intervals (at least 15 minutes).",
	cron: "Use a five-field expression and an IANA time zone.",
	idle: "Runs once after the full idle interval. New main-conversation input or Continue re-arms it.",
};

function SessionPicker({
	session,
	setSession,
}: {
	readonly session: SessionId | undefined;
	readonly setSession: (session: SessionId | undefined) => void;
}) {
	const sessions = useSelection(AutomationSessions, { workspace: PI_WORKSPACE });
	const action = useAction();
	return (
		<div className={styles.field}>
			<label className={styles.field}>
				<span>Session</span>
				<select
					required
					value={session ?? ""}
					disabled={sessions.kind !== "ready"}
					onChange={(event) =>
						setSession(event.target.value ? sessionOf(event.target.value as WorkspaceId) : undefined)
					}
				>
					<option value="">{sessions.kind === "loading" ? "Loading sessions…" : "Select a session"}</option>
					{sessions.kind === "ready" &&
						sessions.rows.map((row) => (
							<option key={row.row} value={row.row}>
								{row.name}
							</option>
						))}
				</select>
			</label>
			{sessions.kind === "ready" && sessions.moreAfter && (
				<Button
					type="button"
					hierarchy="tertiary"
					pending={action.pending}
					onClick={() => action.run((ctx) => sessions.more(ctx))}
				>
					Load more sessions
				</Button>
			)}
			<ErrorLine text={sessions.kind === "failed" ? sessions.error : action.error} />
		</div>
	);
}
