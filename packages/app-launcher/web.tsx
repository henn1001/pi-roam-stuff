import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { rankLabel } from "@earendil-works/pi-roam/v1/mentions";
import {
	type Command,
	command,
	ErrorLine,
	FolderIcon,
	plugin,
	thingPage,
	useAction,
	useCommand,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { CommandGroup, CommandItem, useCommandMenuQuery } from "@earendil-works/pi-roam/v1/web/commands";
import { SessionParts, type SideCommandsProps, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useState } from "react";
import { messages } from "./messages.ts";
import { Launcher, LauncherSettingsKind } from "./own.ts";
import { appLauncher } from "./plugin.ts";
import { LauncherSettingsPart } from "./settings-view.tsx";

const OpenIn: Command = { id: appLauncher.id("open-in"), title: messages.message("open"), icon: FolderIcon };
const token = plugin("henn1001.app-launcher").sidePart<undefined>("command-host");

export default defineFacet((_host, self) => {
	thingPage(self, LauncherSettingsKind, {
		title: messages.message("settings"),
		icon: FolderIcon,
		configuration: true,
		face: { manage: [] },
		views: [],
		settings: { component: LauncherSettingsPart },
	});
	command(self, OpenIn);
	self.contribute(Translations, messages.translations);
	self.contribute(SessionParts, [
		sidePart({
			token,
			title: messages.message("open"),
			icon: FolderIcon,
			component: () => null,
			opens: "open",
			commands: Commands,
		}),
	]);
});

/** A command host sits in the session scope even while the focused pane changes. */
function Commands({ session }: SideCommandsProps<undefined>) {
	const hold = useHeld(Launcher, { session }, []);
	const held = hold.kind === "ready" ? hold.held : undefined;
	useCommand(OpenIn, held ? () => ({ page: <Apps held={held} /> }) : undefined);
	return null;
}

function Apps({ held }: { held: Extract<ReturnType<typeof useHeld<typeof Launcher>>, { kind: "ready" }>["held"] }) {
	const action = useAction(held);
	const query = useCommandMenuQuery();
	const { t } = useMessages(messages);
	const [apps, setApps] = useState<{ id: string; label: string }[] | undefined>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: Re-run only when the held capability changes.
	useEffect(() => {
		let active = true;
		void action
			.run((ctx) => held.plain.list(ctx))
			.then((result) => {
				if (active && result.kind === "done") setApps(result.value);
			});
		return () => {
			active = false;
		};
	}, [held]);
	return (
		<CommandGroup
			title={messages.message(
				action.error ? "apps" : apps === undefined ? "loading" : apps.length === 0 ? "empty" : "apps",
			)}
		>
			{action.error && <ErrorLine text={action.error} />}
			{(apps ?? [])
				.filter((entry) => !query || rankLabel(query, entry.label) > 0)
				.map((entry) => (
					<CommandItem
						key={entry.id}
						title={entry.label}
						hint={t("apps")}
						onPick={() => action.run((ctx) => held.plain.launch({ id: entry.id }, ctx))}
					/>
				))}
		</CommandGroup>
	);
}
