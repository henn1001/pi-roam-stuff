import { contextReset } from "./plugin.ts";

export const messages = contextReset.messages({
	en: {
		reset: "Reset context",
		confirmText: "Reset the model context? Earlier messages will remain available in the transcript.",
		settingsTitle: "Context reset",
		settingsNote: "Reset message",
		settingsDescription: "The message placed in the model context after a reset.",
		settingsDisabled: "Disabled here: context resets cannot resolve a message.",
		readSettings: "See the reset message",
		editSettings: "Change the reset message",
		empty: "Empty message",
		save: "Save",
		accepted: "Reset accepted. It may still be pending.",
		placed: "Context reset. Earlier messages remain available.",
	},
});
