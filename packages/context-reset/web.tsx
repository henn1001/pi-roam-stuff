import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	type Command,
	CompressIcon,
	ConfirmSheet,
	command,
	thingPage,
	useCommand,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { usePaneShown } from "@earendil-works/pi-roam/v1/web/layout";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import { messages } from "./messages.ts";
import { ContextReset } from "./own.ts";
import { contextReset } from "./plugin.ts";
import { ResetSettings } from "./settings.ts";
import { ResetSettingsMake, ResetSettingsView } from "./settings-web.tsx";

const Reset: Command = { id: contextReset.id("reset-context"), title: messages.message("reset"), icon: CompressIcon };

export default defineFacet((_host, self) => {
	command(self, Reset);
	thingPage(self, ResetSettings, {
		title: messages.message("settingsTitle"),
		icon: CompressIcon,
		views: [],
		configuration: true,
		make: { component: ResetSettingsMake },
		settings: { component: ResetSettingsView },
		hiddenLine: messages.message("settingsDisabled"),
	});
	self.contribute(Translations, messages.translations);
	composerPart(self, { slot: "below", part: contextReset.id("command-host"), component: CommandHost });
});

function CommandHost({ where }: ComposerButtonProps) {
	if (where.session === undefined || where.conversation === undefined) return null;
	return <ConversationCommand session={where.session} conversation={where.conversation} />;
}

function ConversationCommand({
	session,
	conversation,
}: {
	session: NonNullable<ComposerButtonProps["where"]["session"]>;
	conversation: NonNullable<ComposerButtonProps["where"]["conversation"]>;
}) {
	const shown = usePaneShown();
	const main = useMainConversation(session);
	const feed = useHeld(AgentConversation, { session, conversation }, ["view"]);
	const reset = useHeld(ContextReset, { session }, []);
	const held = reset.kind === "ready" ? reset.held : undefined;
	const [confirming, setConfirming] = useState(false);
	const [notice, setNotice] = useState<"placed" | "pending">();
	const { t } = useMessages(messages);
	// The feed's live document marks a run; an unavailable view is not evidence that it is idle.
	const view =
		feed.kind === "ready" ? (feed.held.data.view as { docs?: { "pi.live"?: { run?: unknown } } } | null) : null;
	const idle = view?.docs?.["pi.live"] !== undefined && view.docs["pi.live"].run === undefined;
	const configure = held?.can.configure;
	useCommand(
		Reset,
		shown && main.kind === "ready" && main.main === conversation && idle && configure && !confirming
			? () => {
					setNotice(undefined);
					setConfirming(true);
				}
			: undefined,
	);
	return (
		<>
			{confirming && configure ? (
				<ConfirmSheet
					title={t("reset")}
					text={t("confirmText")}
					act={t("reset")}
					danger={false}
					onClose={() => setConfirming(false)}
					onConfirm={async (ctx) => setNotice(await configure.reset({ conversation }, ctx))}
				/>
			) : null}
			{notice ? <output>{t(notice === "placed" ? "placed" : "accepted")}</output> : null}
		</>
	);
}
