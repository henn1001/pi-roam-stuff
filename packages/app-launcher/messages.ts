import { appLauncher } from "./plugin.ts";

export const messages = appLauncher.messages({
	en: {
		open: "Open in…",
		apps: "Open on the Pi host",
		loading: "Loading applications…",
		empty: "No applications configured",
	},
});
