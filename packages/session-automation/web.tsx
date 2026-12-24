// Registers the Automation tool switches, the Coding header action, and its hosted Automations page.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CalendarMonthIcon, CheckRow, thingPage } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { AUTOMATION_SWITCHES, AutomationsPageKind, AutomationToolsKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { AUTOMATIONS_SECTION, AutomationsPage, AutomationsRouteIcon, AutomationsView } from "./rail-section.tsx";
import { WorkflowSettingsPart } from "./workflow-settings.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	switchesPage(self, AutomationToolsKind, {
		makeRow: CheckRow,
		title: messages.message("kindTitle"),
		icon: CalendarMonthIcon,
		switches: AUTOMATION_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: {
			schedule: { label: messages.message("toolSchedule") },
			list: { label: messages.message("toolList") },
			change: { label: messages.message("toolChange") },
			pause: { label: messages.message("toolPause") },
			resume: { label: messages.message("toolResume") },
			run: { label: messages.message("toolRun") },
			remove: { label: messages.message("toolRemove") },
		},
	});
	thingPage(self, AutomationsPageKind, {
		title: messages.message("automations"),
		icon: AutomationsRouteIcon,
		configuration: true,
		settings: { component: WorkflowSettingsPart },
		views: [
			{ id: AutomationsView, title: messages.message("automations"), component: AutomationsPage, area: "main" },
		],
	});
	self.contribute(CodingRailSections, [AUTOMATIONS_SECTION]);
});
