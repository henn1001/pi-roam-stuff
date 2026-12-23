import { Button, Field, Stack, TextArea } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	RowHeading,
	RowList,
	RowNote,
	SheetFrame,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useHeld,
	useMe,
	useMessages,
	useSheet,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import { DEFAULT, validateEntries } from "./entries.ts";
import { messages } from "./messages.ts";
import { LauncherSettings, type LauncherSettingsKind, type SettingsView } from "./own.ts";

export function LauncherSettingsPart({ readOnly, workspace }: ThingSettingsProps<typeof LauncherSettingsKind>) {
	const me = useMe();
	return me?.kind === "person" && me.owner ? (
		<Settings key={workspace} workspace={workspace} readOnly={readOnly} />
	) : null;
}

function Settings({ workspace, readOnly }: { workspace: WorkspaceId; readOnly: boolean }) {
	const { t } = useMessages(messages);
	const hold = useHeld(LauncherSettings, { workspace }, []);
	switch (hold.kind) {
		case "loading":
			return <RowNote>{t("settingsLoading")}</RowNote>;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "unavailable":
			return <RowNote>{t("settingsUnavailable")}</RowNote>;
		case "ready":
			return <Editor held={hold.held} readOnly={readOnly} />;
	}
}

type SettingsHold = Extract<ReturnType<typeof useHeld<typeof LauncherSettings>>, { kind: "ready" }>["held"];

function Editor({ held, readOnly }: { held: SettingsHold; readOnly: boolean }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const sheet = useSheet();
	const [settings, setSettings] = useState<SettingsView>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: Re-run only when the held capability changes.
	useEffect(() => {
		let active = true;
		void action
			.run((ctx) => held.plain.read(ctx))
			.then((result) => {
				if (active && result.kind === "done") setSettings(result.value);
			});
		return () => {
			active = false;
		};
	}, [held]);

	if (!settings) return action.error ? <ErrorLine text={action.error} /> : <RowNote>{t("settingsLoading")}</RowNote>;
	const editable = !readOnly && !action.pending;
	const inherited = settings.scope !== "global" && settings.saved.useFile === null;
	const edit = async (value: Parameters<typeof held.plain.save>[0]) => {
		const result = await action.run((ctx) => held.plain.save(value, ctx));
		if (result.kind === "done") {
			setSettings(result.value);
			sheet.close();
		}
	};
	return (
		<Stack gap="small">
			<RowNote>{t("note")}</RowNote>
			<RowList>
				<SwitchRow
					label={t("file")}
					description={inherited ? t("fileInherited", settings.filePath) : settings.filePath}
					data={{ "data-launcher-file-switch": "" }}
					checked={settings.useFile}
					onChange={editable ? (useFile) => void edit({ useFile }) : undefined}
				/>
				{settings.scope !== "global" && !inherited && !readOnly && (
					<ValueRow label={t("inherit")} onChoose={editable ? () => void edit({ useFile: null }) : undefined} />
				)}
				<ValueRow
					label={t("editAsJson")}
					value={settings.saved.list === null ? t("absent") : t("count", settings.saved.list.length)}
					data={{ "data-launcher-json-open": "" }}
					onChoose={editable ? () => sheet.open("launcher-json") : undefined}
				/>
			</RowList>
			<RowHeading>{t("sources")}</RowHeading>
			<RowNote>{t("sourcesNote")}</RowNote>
			<RowList>
				{settings.sources.map(({ source, status, count }) => (
					<ValueRow
						key={source}
						label={t(source === "file" ? "hostFile" : source)}
						data={{ "data-launcher-source": source, "data-launcher-status": status }}
						value={count === null ? t(status) : `${t(status)} · ${t("count", count)}`}
					/>
				))}
			</RowList>
			{sheet.isOpen("launcher-json") ? (
				<SheetFrame title={t("editAsJson")} onClose={sheet.close}>
					<JsonForm
						settings={settings}
						save={(list) => edit({ list })}
						pending={action.pending}
						error={action.error}
					/>
				</SheetFrame>
			) : (
				<ErrorLine text={action.error} />
			)}
		</Stack>
	);
}

function JsonForm({
	settings,
	save,
	pending,
	error,
}: {
	settings: SettingsView;
	save: (list: SettingsView["saved"]["list"]) => Promise<void>;
	pending: boolean;
	error: Parameters<typeof ErrorLine>[0]["text"];
}) {
	const { t } = useMessages(messages);
	const [draft, setDraft] = useState(() =>
		JSON.stringify(settings.saved.list ?? (settings.scope === "global" ? DEFAULT : []), null, 2),
	);
	const [problem, setProblem] = useState<string>();
	return (
		<Stack gap="small">
			<Field.Root>
				<Field.Label>{t("entriesHelp")}</Field.Label>
				<TextArea
					data-launcher-json=""
					monospace
					rows={12}
					spellCheck={false}
					readOnly={pending}
					value={draft}
					onValueChange={(value) => {
						setDraft(value);
						setProblem(undefined);
					}}
				/>
			</Field.Root>
			<ErrorLine text={problem ?? error} />
			<Stack direction="row" gap="small">
				{settings.saved.list !== null && (
					<Button disabled={pending} onClick={() => void save(null)}>
						{t("remove")}
					</Button>
				)}
				<Button
					data-launcher-json-save=""
					pending={pending}
					onClick={() => {
						let list: ReturnType<typeof validateEntries>;
						try {
							list = validateEntries(JSON.parse(draft));
						} catch (error) {
							setProblem((error as Error).message);
							return;
						}
						void save(list);
					}}
				>
					{t("save")}
				</Button>
			</Stack>
		</Stack>
	);
}
