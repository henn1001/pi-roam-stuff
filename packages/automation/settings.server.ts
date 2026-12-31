import { allow, constant, deny, type FacetHost, forbidden, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { AutomationStore } from "./own.server.ts";
import { WorkflowSettings } from "./workflow.ts";

/** A settings reference binds every store operation to a single configured session. */
export function serveWorkflowSettings(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		WorkflowSettings,
		({ session }, principal, _admitted, self) => {
			if (principal.kind !== "person") throw forbidden("automation: person required");
			const actor = principal.person;
			const store = self.get(AutomationStore, {});
			return {
				list: (_, ctx) => store.workflows({ session }, ctx),
				target: (_, ctx) => store.target({ session, actor }, ctx),
				testPrecheck: (input, ctx) => store.testPrecheck({ ...input, session, actor }, ctx),
				save: (input, ctx) => store.saveWorkflow({ ...input, session, actor }, ctx),
				enable: (input, ctx) => store.enableWorkflow({ ...input, session, actor }, ctx),
				remove: (input, ctx) => store.removeWorkflow({ ...input, session, actor }, ctx),
			};
		},
		{
			admit: ({ session }, principal, self) => {
				const refused = deny("automation: session Configure access required");
				if (principal.kind !== "person" || principal.signIn === undefined) return constant(refused);
				const { answer } = self.get(SessionAccess, { session, callerKey: callerKey(principal) });
				return self.derive([answer], ([access]) =>
					access?.ticks.includes("configure") ? allow({ granted: ["configure"] }) : refused,
				);
			},
		},
	);
}
