import { Button } from "@earendil-works/elanor-react";
import { type SessionId, sessionOf } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ConfirmSheet,
	ErrorLine,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useLocate,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import styles from "./automations.module.css";
import type { AutomationsPageKind } from "./contract.ts";
import { type SavedWorkflow, WorkflowSettings, workflowOutcomeLabel, workflowState } from "./workflow.ts";
import { type EditWorkflow, WorkflowDialog } from "./workflow-editor.tsx";

/** Session settings still offer workflows to anyone with Configure, independently of the owner overview. */
export function WorkflowSettingsPart({ workspace, thing }: ThingSettingsProps<typeof AutomationsPageKind>) {
	const located = useLocate({ kind: "thing", workspace, thing });
	const place = located.kind === "ready" ? located.path.at(-1) : undefined;
	if (place?.kind !== SessionWorkspace.name) return null;
	return <SessionWorkflows key={workspace} session={sessionOf(workspace)} sessionName={place.name} />;
}

function SessionWorkflows({ session, sessionName }: { readonly session: SessionId; readonly sessionName: string }) {
	const ref = useHeld(WorkflowSettings, { session }, []);
	const held = ref.kind === "ready" ? ref.held : undefined;
	const configure = held?.can.configure;
	const action = useAction(held);
	const read = useAction(held);
	const readRun = read.run;
	const [rows, setRows] = useState<readonly SavedWorkflow[]>([]);
	const [edit, setEdit] = useState<EditWorkflow>();
	const [remove, setRemove] = useState<SavedWorkflow>();
	const [revision, setRevision] = useState(0);
	const refresh = () => setRevision((value) => value + 1);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a successful mutation refreshes immediately instead of waiting for the poll.
	useEffect(() => {
		if (configure === undefined) return;
		let active = true;
		const reload = () =>
			void readRun(async (ctx) => {
				const current = await configure.list({}, ctx);
				if (active) setRows(current);
			});
		reload();
		const timer = setInterval(reload, 2_000);
		return () => {
			active = false;
			clearInterval(timer);
		};
	}, [configure, readRun, revision]);
	if (configure === undefined) return null;
	return (
		<section className={styles.settings} aria-label="Session Automation">
			<header className={styles.actionHead}>
				<h3>Session Automation</h3>
				<Button hierarchy="secondary" onClick={() => setEdit({ session, sessionName })}>
					New automation
				</Button>
			</header>
			{rows.map((row) => {
				const status = workflowState(row.definition.trigger, row);
				return (
					<div className={styles.settingsRow} key={row.schedule}>
						<div>
							<button
								type="button"
								className={styles.title}
								onClick={() =>
									setEdit({ session, sessionName, schedule: row.schedule, definition: row.definition })
								}
							>
								{row.definition.name}
							</button>
							<div className={styles.hint}>
								{status}
								{row.outcome && ` · Last outcome: ${workflowOutcomeLabel[row.outcome]}`}
								{row.message && ` · ${row.message}`}
							</div>
						</div>
						<div className={styles.footerButtons}>
							<Button
								hierarchy="tertiary"
								disabled={action.pending}
								onClick={() =>
									action.run(async (ctx) => {
										await configure.enable({ schedule: row.schedule, enabled: !row.enabled }, ctx);
										refresh();
									})
								}
							>
								{row.enabled ? "Pause" : "Resume"}
							</Button>
							<Button hierarchy="tertiary" disabled={action.pending} onClick={() => setRemove(row)}>
								Delete…
							</Button>
						</div>
					</div>
				);
			})}
			<ErrorLine text={action.error ?? read.error} />
			{edit && <WorkflowDialog edit={edit} onClose={() => setEdit(undefined)} onSave={refresh} />}
			{remove && (
				<ConfirmSheet
					title="Delete automation?"
					act="Delete automation"
					text={`“${remove.definition.name}” will no longer run. Prompts already sent are not withdrawn.`}
					onClose={() => setRemove(undefined)}
					onConfirm={async (ctx) => {
						await configure.remove({ schedule: remove.schedule }, ctx);
						refresh();
					}}
				/>
			)}
		</section>
	);
}
