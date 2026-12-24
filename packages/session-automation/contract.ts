// The automation tools kind (`henn1001.session-automation.tools`): whether the session's agents get the schedule tools
// (`henn1001__session_automation__tools__schedule`, `__list`, `__change`, `__pause`, `__resume`, `__run`, `__remove`), one
// switch each. The plugin seeds one in Pi, so every session has them unless a place hides it or a nearer one overrides
// it. Data only: every facet imports it.

import { admin, type IdOf, obj } from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { automationPlugin } from "./plugin.ts";

/** The schedule tools' switches, in the order Settings shows them. */
export const AUTOMATION_SWITCHES = ["schedule", "list", "change", "pause", "resume", "run", "remove"] as const;

/** The automation tools: one switch per tool; Use gives the agents those switched on. */
export const AutomationToolsKind = automationPlugin.thing(
	"tools",
	toolSwitches(AUTOMATION_SWITCHES, "Automation tools"),
);

/** An automation tools thing's id. */
export type AutomationToolsId = IdOf<typeof AutomationToolsKind>;

/** A fixed navigation target that Coding can host in its main area. It stores no automation data. */
export const AutomationsPageKind = automationPlugin.thing("page", {
	version: 1,
	ticks: { view: { label: messages.message("automations"), atLeast: admin, for: "people", gives: [] } },
	input: obj({}),
	seed: { name: "Automations", input: {} },
});

/** Live sessions for the create dialog, in the caller's normal session visibility. */
export const AutomationSessions = automationPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "below",
	sort: [{ by: "touchedAt", dir: "desc" }],
});
