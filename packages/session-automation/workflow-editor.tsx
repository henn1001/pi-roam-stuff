import { Button, IconButton, Input, Menu, Modal, TextArea } from "@earendil-works/elanor-react";
import { PI_WORKSPACE, type SessionId, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	AddIcon,
	ArrowDownwardIcon,
	ArrowUpwardIcon,
	CloseIcon,
	ErrorLine,
	useAction,
	useHeld,
	useSelection,
} from "@earendil-works/pi-roam/v1/web";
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
import { NAME_MAX, PROMPT_MAX, type ScheduleId, type WorkflowDefinition, WorkflowSettings } from "./workflow.ts";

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
	const [actions, setActions] = useState(() =>
		(edit?.definition?.actions ?? ([{ kind: "prompt", prompt: "" }] as const)).map((item, index) => ({
			...item,
			id: index,
		})),
	);
	const nextAction = useRef(actions.length);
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
	const old = edit?.definition?.actions.flatMap((item) => (item.kind === "command" ? [item.command] : [])) ?? [];
	const confirmations = new Set(
		actions.flatMap((item) => {
			if (item.kind !== "command") return [];
			const i = old.findIndex(
				(previous) =>
					commandKey(previous) === commandKey(item.command) && previous.argument === item.command.argument,
			);
			if (i >= 0) {
				old.splice(i, 1);
				return [];
			}
			const confirm = describe(item.command)?.confirm;
			return confirm === undefined ? [] : [confirm];
		}),
	);
	const valid =
		(confirmations.size === 0 || confirmed) &&
		configure !== undefined &&
		name.trim() !== "" &&
		actions.every((item) => item.kind === "command" || item.prompt.trim() !== "") &&
		validTrigger;
	const move = (from: number, to: number) => {
		const ordered = [...actions];
		[ordered[from], ordered[to]] = [ordered[to]!, ordered[from]!];
		setActions(ordered);
	};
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
												actions: actions.map(({ id: _id, ...item }) => item),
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
									<Modal.Description>Actions run in the selected session.</Modal.Description>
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
									<section className={styles.actions} aria-labelledby={`${fieldPrefix}-actions`}>
										<h3 id={`${fieldPrefix}-actions`}>Actions</h3>
										<p className={styles.hint}>
											Actions run in order. The next action starts after the previous one finishes.
										</p>
										{actions.map((item, index) => {
											const description = item.kind === "command" ? describe(item.command) : undefined;
											const setCommand = (command: CommandSelection) => {
												setConfirmed(false);
												setActions(
													actions.map((other) =>
														other.id === item.id ? { id: item.id, kind: "command", command } : other,
													),
												);
											};
											return (
												<div className={styles.field} key={item.id}>
													<div className={styles.actionHead}>
														<label className={styles.hint} htmlFor={`${fieldPrefix}-${item.id}`}>
															Action {index + 1}{" "}
															<span className={styles.type}>
																{item.kind === "prompt" ? "Send prompt" : "Run command"}
															</span>
														</label>
														{actions.length > 1 && (
															<div>
																<IconButton
																	type="button"
																	hierarchy="tertiary"
																	aria-label={`Move up action ${index + 1}`}
																	disabled={index === 0}
																	onClick={() => move(index, index - 1)}
																>
																	<ArrowUpwardIcon />
																</IconButton>
																<IconButton
																	type="button"
																	hierarchy="tertiary"
																	aria-label={`Move down action ${index + 1}`}
																	disabled={index === actions.length - 1}
																	onClick={() => move(index, index + 1)}
																>
																	<ArrowDownwardIcon />
																</IconButton>
																<IconButton
																	type="button"
																	hierarchy="tertiary"
																	aria-label={`Remove action ${index + 1}`}
																	onClick={() =>
																		setActions(actions.filter((other) => other.id !== item.id))
																	}
																>
																	<CloseIcon />
																</IconButton>
															</div>
														)}
													</div>
													{item.kind === "command" ? (
														<>
															<select
																id={`${fieldPrefix}-${item.id}`}
																value={commandKey(item.command)}
																onChange={(event) => {
																	const selected = commands.find(
																		(command) => commandKey(command) === event.target.value,
																	);
																	if (selected)
																		setCommand({ id: selected.id, version: selected.version });
																}}
															>
																{description === undefined && (
																	<option value={commandKey(item.command)}>
																		{item.command.id} (unavailable)
																	</option>
																)}
																{commands.map((command) => (
																	<option key={commandKey(command)} value={commandKey(command)}>
																		{command.label}
																	</option>
																))}
															</select>
															{description?.argument && (
																<label
																	className={styles.field}
																	htmlFor={`${fieldPrefix}-${item.id}-argument`}
																>
																	<span>{description.argument.label}</span>
																	<TextArea
																		id={`${fieldPrefix}-${item.id}-argument`}
																		value={item.command.argument ?? ""}
																		maxLength={description.argument.max}
																		onChange={(event) =>
																			setCommand({
																				...item.command,
																				argument: event.target.value || undefined,
																			})
																		}
																	/>
																</label>
															)}
														</>
													) : (
														<TextArea
															id={`${fieldPrefix}-${item.id}`}
															required
															maxLength={PROMPT_MAX}
															value={item.prompt}
															onChange={(event) =>
																setActions(
																	actions.map((other) =>
																		other.id === item.id && other.kind === "prompt"
																			? { ...other, prompt: event.target.value }
																			: other,
																	),
																)
															}
															placeholder="What should the agent do?"
														/>
													)}
												</div>
											);
										})}
										<Menu.Root>
											<Menu.Trigger
												render={
													<Button
														type="button"
														hierarchy="tertiary"
														iconStart={<AddIcon />}
														className={styles.addAction}
													/>
												}
											>
												Add action
											</Menu.Trigger>
											<Menu.Portal>
												<Menu.Positioner align="start">
													<Menu.Popup>
														<Menu.Item
															onClick={() =>
																setActions([
																	...actions,
																	{ id: nextAction.current++, kind: "prompt", prompt: "" },
																])
															}
														>
															Send prompt
														</Menu.Item>
														<Menu.Item
															disabled={commands.length === 0}
															onClick={() => {
																const first = commands[0];
																if (!first) return;
																setConfirmed(false);
																setActions([
																	...actions,
																	{
																		id: nextAction.current++,
																		kind: "command",
																		command: { id: first.id, version: first.version },
																	},
																]);
															}}
														>
															Run command
														</Menu.Item>
													</Menu.Popup>
												</Menu.Positioner>
											</Menu.Portal>
										</Menu.Root>
									</section>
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
									{confirmations.size > 0 && (
										<label>
											<input
												type="checkbox"
												checked={confirmed}
												onChange={(event) => setConfirmed(event.target.checked)}
											/>
											{[...confirmations].join(" ")}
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
	idle: "Runs after the session has been idle for the full interval.",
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
