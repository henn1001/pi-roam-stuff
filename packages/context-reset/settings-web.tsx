import { Button, Field, Stack, TextArea } from "@earendil-works/elanor-react";
import type { ThingId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	type MakeProps,
	RowList,
	RowNote,
	SheetFrame,
	TextRow,
	type ThingSettingsProps,
	useAction,
	useMakeState,
	useMessages,
	useOverriddenStart,
	useWatch,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { messages } from "./messages.ts";
import { DEFAULT_NOTE, ResetSettings } from "./settings.ts";

type Props = MakeProps<{ readonly note: string }>;
const READ = ["note"] as const;

/** An override starts as a copy of the setting above it. */
export function ResetSettingsMake({ overrides, ...props }: Props) {
	return overrides === undefined ? (
		<MakeForm {...props} start={DEFAULT_NOTE} />
	) : (
		<FromSetting {...props} thing={overrides} />
	);
}

function FromSetting({ thing, ...props }: Props & { readonly thing: ThingId }) {
	const { start } = useOverriddenStart(ResetSettings, props.workspace, thing, READ, (data) => data.note, DEFAULT_NOTE);
	return start === undefined ? null : <MakeForm {...props} start={start} />;
}

function MakeForm({ onState, start, blocked, prefill }: Props & { readonly start: string }) {
	const { t } = useMessages(messages);
	const [note, setNote] = useState(prefill?.note ?? start);
	useMakeState(onState, () => ({ kind: "ready", input: { note } }), [note]);
	return (
		<Field.Root>
			<Field.Label>{t("settingsNote")}</Field.Label>
			<TextArea data-reset-settings-make="" disabled={blocked} onValueChange={setNote} rows={6} value={note} />
		</Field.Root>
	);
}

/** The Settings row and its editor; inherited settings are read-only. */
export function ResetSettingsView({ held, readOnly }: ThingSettingsProps<typeof ResetSettings>) {
	const note = useWatch(held.can.read?.note);
	const edit = readOnly ? undefined : held.can.edit;
	const { t } = useMessages(messages);
	const action = useAction(held);
	const [draft, setDraft] = useState<string>();
	if (note === undefined) return null;
	return (
		<>
			<RowNote>{t("settingsDescription")}</RowNote>
			<RowList>
				<TextRow
					data={{ "data-reset-settings-note": "" }}
					empty={t("empty")}
					text={note}
					onChoose={() => setDraft(note)}
				/>
			</RowList>
			{draft !== undefined ? (
				<SheetFrame title={t("settingsNote")} onClose={() => setDraft(undefined)}>
					<Stack align="stretch" gap="small">
						<Field.Root>
							<Field.Label>{t("settingsNote")}</Field.Label>
							<TextArea
								data-reset-settings-editor=""
								value={draft}
								rows={6}
								readOnly={edit === undefined || action.pending}
								onValueChange={setDraft}
							/>
						</Field.Root>
						<ErrorLine text={action.error} />
						{edit ? (
							<Stack align="end">
								<Button
									data-reset-settings-save=""
									disabled={action.pending || draft === note}
									onClick={() => {
										void action
											.run((ctx) => edit.set({ note: draft }, ctx))
											.then((result) => {
												if (result.kind === "done") setDraft(undefined);
											});
									}}
								>
									{t("save")}
								</Button>
							</Stack>
						) : null}
					</Stack>
				</SheetFrame>
			) : null}
		</>
	);
}
