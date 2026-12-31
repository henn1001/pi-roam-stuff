import { Button, IconButton, Input, Modal, TextArea } from "@earendil-works/elanor-react";
import { type Context, PI_WORKSPACE, type SessionId, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CloseIcon, ConfirmSheet, ErrorLine, useAction, useHeld, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useId, useRef, useState } from "react";
import styles from "./automations.module.css";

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
	type PrecheckDiagnostics,
	type ScheduleId,
	type WorkflowDefinition,
	WorkflowSettings,
} from "./workflow.ts";

import { firstWorkflowSlot } from "./workflow-time.ts";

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
	const targetRead = useAction(held.kind === "ready" ? held.held : undefined);
	const readTarget = targetRead.run;
	const [target, setTarget] = useState<{
		session: SessionId;
		hostLabel?: string;
		folder: string;
		reachable: boolean;
		shellAllowed: boolean;
	}>();
	const [retry, setRetry] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: retry repeats a failed lookup.
	useEffect(() => {
		if (!configure || !session) return;
		let active = true;
		void readTarget(async (ctx) => {
			const details = await configure.target({}, ctx);
			if (active) setTarget({ session, ...details });
		});
		return () => {
			active = false;
		};
	}, [configure, session, readTarget, retry]);
	const [confirmation, setConfirmation] = useState<"discard" | "test" | "save">();
	const [preview, setPreview] = useState<PrecheckDiagnostics>();
	const [command, setCommand] = useState(edit?.definition?.precheck?.command ?? "");
	const [timeout, setTimeoutText] = useState(String(edit?.definition?.precheck?.timeoutSeconds ?? 60));
	const [grace, setGrace] = useState(String(edit?.definition?.graceMinutes ?? (edit?.definition ? "" : 720)));
	const [customGrace, setCustomGrace] = useState(() => !["", "0", "60", "720", "1440"].includes(grace));
	const currentTarget = target?.session === session ? target : undefined;

	const precheck = command.trim() ? { command, timeoutSeconds: Number(timeout) } : undefined;
	const shellAllowed = target?.session === session && target?.shellAllowed === true;
	const validCheck =
		precheck === undefined ||
		(shellAllowed && /^\d+$/.test(timeout) && Number(timeout) > 0 && Number(timeout) <= 600);
	const [name, setName] = useState(edit?.definition?.name ?? "");
	const [trigger, setTrigger] = useState(() => {
		const fields = triggerFields(edit?.definition?.trigger ?? { kind: "delay", minutes: 10 });
		if (edit?.definition === undefined) fields.timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
		return fields;
	});
	const original = edit?.definition?.action;
	const [prompt, setPrompt] = useState(original?.kind === "prompt" ? original.prompt : "");
	const initialTrigger = useRef(JSON.stringify(trigger));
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
	let next = 0;
	let triggerError: string | undefined;
	const definitionTrigger = validTrigger ? workflowTrigger(trigger, edit?.definition?.trigger) : undefined;
	if (definitionTrigger) {
		try {
			next = firstWorkflowSlot(definitionTrigger, Date.now());
		} catch (error) {
			triggerError = error instanceof Error ? error.message : String(error);
		}
	}
	const valid =
		definitionTrigger !== undefined &&
		!triggerError &&
		configure !== undefined &&
		name.trim() !== "" &&
		prompt.trim() !== "" &&
		validTrigger &&
		validCheck;
	const dirty =
		session !== edit?.session ||
		command !== (edit?.definition?.precheck?.command ?? "") ||
		timeout !== String(edit?.definition?.precheck?.timeoutSeconds ?? 60) ||
		grace !== String(edit?.definition?.graceMinutes ?? (edit?.definition ? "" : 720)) ||
		name !== (edit?.definition?.name ?? "") ||
		prompt !== (original?.kind === "prompt" ? original.prompt : "") ||
		JSON.stringify(trigger) !== initialTrigger.current;
	const close = () => {
		if (action.pending || confirmation) return;
		if (dirty) setConfirmation("discard");
		else onClose();
	};
	const save = async (ctx: Context) => {
		if (!valid || !configure || !definitionTrigger) return;
		await configure.save(
			{
				schedule: edit?.schedule,
				confirmed: precheck !== undefined,
				definition: {
					name: name.trim(),
					trigger: definitionTrigger,
					action: { kind: "prompt", prompt },
					precheck,
					graceMinutes: trigger.kind === "idle" || grace === "" ? undefined : Number(grace),
				},
			},
			ctx,
		);
		onSave?.();
		onClose();
	};
	const machine = currentTarget?.hostLabel ?? "the selected session host";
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
								if (!valid || action.pending || confirmation) return;
								if (precheck) setConfirmation("save");
								else void action.run(save);
							}}
						>
							<header className={styles.dialogHead}>
								<div>
									<Modal.Title>{editing ? "Edit automation" : "New automation"}</Modal.Title>
									<Modal.Description>Send one prompt to an existing session.</Modal.Description>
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
									<div className={styles.editorStack}>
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
										<label className={`${styles.field} ${styles.prompt}`} htmlFor={`${fieldPrefix}-prompt`}>
											<span>Prompt</span>
											<TextArea
												id={`${fieldPrefix}-prompt`}
												required
												maxLength={PROMPT_MAX}
												value={prompt}
												onChange={(event) => setPrompt(event.target.value)}
												placeholder="What should the agent do?"
											/>
										</label>
									</div>
									<div className={styles.editorStack}>
										{edit === undefined ? (
											<SessionPicker
												session={session}
												setSession={(next) => {
													setSession(next);
													setPreview(undefined);
												}}
											/>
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
										{currentTarget && (
											<p className={styles.hint}>
												{currentTarget.hostLabel ?? "Unnamed host"} · {currentTarget.folder} · inherited
												from session{!currentTarget.reachable && " · Host unreachable"}
											</p>
										)}

										<section className={styles.triggers}>
											<label className={styles.field}>
												<span>Schedule</span>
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
											<div className={styles.pair}>
												{duration && (
													<label className={styles.field}>
														<span>Minutes</span>
														<input
															type="number"
															required
															min={minimum}
															max={525600}
															value={trigger.minutes}
															onChange={(event) =>
																setTrigger({ ...trigger, minutes: event.target.value })
															}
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
												{(calendar || trigger.kind === "cron") && (
													<>
														{trigger.kind === "weekly" && (
															<label className={styles.field}>
																<span>Day of week</span>
																<select
																	value={trigger.day}
																	onChange={(event) =>
																		setTrigger({ ...trigger, day: event.target.value })
																	}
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
																onChange={(event) =>
																	setTrigger({ ...trigger, timeZone: event.target.value })
																}
																placeholder="Europe/Vienna"
															/>
														</label>
													</>
												)}
												{trigger.kind !== "idle" && (
													<label className={styles.field}>
														<span>Missed-run grace</span>
														<select
															value={customGrace ? "custom" : grace}
															onChange={(event) => {
																const value = event.target.value;
																setCustomGrace(value === "custom");
																if (value === "custom") {
																	if (grace === "") setGrace("720");
																} else setGrace(value);
															}}
														>
															<option value="720">12 hours</option>
															<option value="60">1 hour</option>
															<option value="1440">24 hours</option>
															<option value="0">Off</option>
															{edit?.definition && edit.definition.graceMinutes === undefined && (
																<option value="">No limit (legacy)</option>
															)}
															<option value="custom">Custom</option>
														</select>
													</label>
												)}
												{trigger.kind !== "idle" && customGrace && (
													<label className={styles.field}>
														<span>Grace (minutes)</span>
														<input
															type="number"
															min={0}
															max={525600}
															required
															value={grace}
															onChange={(event) => setGrace(event.target.value)}
														/>
													</label>
												)}
											</div>
											<p className={styles.hint}>
												{trigger.kind === "idle"
													? "No catch-up after downtime."
													: grace === "0"
														? "Skips missed runs."
														: "On reconnect, consider only the newest missed run."}
											</p>
											<p className={styles.hint}>{TRIGGER_HINTS[trigger.kind]}</p>
											<ErrorLine text={triggerError} />
										</section>
										<section className={`${styles.triggers} ${styles.precheck}`}>
											<h3>Precheck (optional)</h3>
											{targetRead.error && (
												<>
													<ErrorLine text={targetRead.error} />
													<Button type="button" hierarchy="secondary" onClick={() => setRetry(retry + 1)}>
														Retry target lookup
													</Button>
												</>
											)}
											<label className={styles.field} htmlFor={`${fieldPrefix}-command`}>
												<span>Bash command</span>
												<TextArea
													id={`${fieldPrefix}-command`}
													maxLength={20000}
													value={command}
													placeholder="test -f ./review-needed"
													disabled={!shellAllowed && !command}
													onChange={(event) => {
														setCommand(event.target.value);
														setPreview(undefined);
													}}
												/>
											</label>
											<p className={styles.hint}>
												{!session
													? "Select a session to check whether its host supports prechecks."
													: !currentTarget
														? "Precheck requires a resolved session host."
														: !shellAllowed
															? "Precheck requires a supported host and Pi owner approval with Use access to that machine."
															: "Runs on this host with access to its files and network. Exit 0 sends the prompt. Other exits and timeouts skip it."}
											</p>
											<div className={styles.precheckActions}>
												<label className={styles.field}>
													<span>Timeout (seconds)</span>
													<input
														type="number"
														min={1}
														max={600}
														required={!!precheck}
														value={timeout}
														disabled={!shellAllowed}
														onChange={(event) => {
															setTimeoutText(event.target.value);
															setPreview(undefined);
														}}
													/>
												</label>
												<Button
													type="button"
													hierarchy="secondary"
													disabled={!configure || !precheck || !validCheck || !target?.reachable}
													onClick={() => setConfirmation("test")}
												>
													Test precheck…
												</Button>
											</div>
											{preview && (
												<div className={styles.details}>
													<span>Private test result</span>
													<p>
														{preview.outcome}
														{preview.exitCode !== undefined && ` · Exit ${preview.exitCode}`}
													</p>
													{preview.stdout && (
														<>
															Standard output
															<pre>
																{preview.stdout}
																{preview.stdoutTruncated && "\n[truncated]"}
															</pre>
														</>
													)}
													{preview.stderr && (
														<>
															Standard error
															<pre>
																{preview.stderr}
																{preview.stderrTruncated && "\n[truncated]"}
															</pre>
														</>
													)}
												</div>
											)}
										</section>
										<ErrorLine text={action.error} />
									</div>
								</fieldset>
							</div>
							<footer className={styles.dialogFoot}>
								{!editing && (
									<div className={styles.hint}>
										<p>New automations start paused. Select Resume to enable the schedule.</p>
										{next > 0 && (
											<p>
												Next run if enabled now:{" "}
												{new Date(next).toLocaleString(
													undefined,
													definitionTrigger?.kind === "cron"
														? { timeZone: definitionTrigger.timeZone, timeZoneName: "short" }
														: undefined,
												)}
											</p>
										)}
									</div>
								)}
								<div className={styles.footerButtons}>
									<Button type="button" hierarchy="secondary" disabled={action.pending} onClick={close}>
										Cancel
									</Button>
									<Button type="submit" disabled={!valid} pending={action.pending}>
										{editing ? "Save changes" : "Save paused"}
									</Button>
								</div>
							</footer>
						</form>
						{confirmation === "discard" && (
							<ConfirmSheet
								title="Discard unsaved changes?"
								act="Discard changes"
								text="Your edits will be lost."
								onClose={() => setConfirmation(undefined)}
								onConfirm={async () => onClose()}
							/>
						)}
						{confirmation === "test" && configure && precheck && (
							<ConfirmSheet
								title="Test the precheck?"
								act="Test precheck"
								text={`Runs the draft command on ${machine} in ${currentTarget?.folder}. It can change files and access the network. No prompt will be sent.`}
								danger={false}
								onClose={() => setConfirmation(undefined)}
								onConfirm={async (ctx) => {
									setPreview(undefined);
									setPreview(await configure.testPrecheck({ precheck, confirmed: true }, ctx));
								}}
							/>
						)}
						{confirmation === "save" && (
							<ConfirmSheet
								title="Authorize this precheck?"
								act={editing ? "Save changes" : "Save paused"}
								text={`Allows the command to run unattended on ${machine} in ${currentTarget?.folder}. It can change files and access the network.`}
								danger={false}
								onClose={() => setConfirmation(undefined)}
								onConfirm={save}
							/>
						)}
					</Modal.Popup>
				</Modal.Viewport>
			</Modal.Portal>
		</Modal.Root>
	);
}

const TRIGGER_HINTS: Record<TriggerOption, string> = {
	hourly: "Runs every hour.",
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
