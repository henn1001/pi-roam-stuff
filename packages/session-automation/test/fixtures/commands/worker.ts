import { defineFacet, plugin } from "@earendil-works/pi-roam/v1";
import { ScheduledCommands } from "../../../command-contract.ts";

const fixture = plugin("henn1001.workflow-test-commands");

export default defineFacet((_host, self) => {
	self.contribute(ScheduledCommands, {
		description: {
			id: fixture.id("check"),
			version: 1,
			label: "Check command argument",
			argument: { label: "Expected value", max: 8 },
		},
		validate: (argument) => argument === "apply",
		dispatch: async () => 42,
		reconcile: async (_conversation, reference) => (reference === 42 ? "applied" : "unknown"),
	});
});
