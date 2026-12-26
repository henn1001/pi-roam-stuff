import { allow, constant, deny, type FacetHost, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { callerKey, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { AutomationStore } from "./own.server.ts";
import { WorkflowSettings } from "./workflow.ts";

/** A settings reference binds every store operation to a single configured session. */
export function serveWorkflowSettings(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		WorkflowSettings,
		({ session }, _principal, _admitted, self) => {
			const store = self.get(AutomationStore, {});
			return {
				list: (_, ctx) => store.workflows({ session }, ctx),
				commands: (_, ctx) => store.commands({ session }, ctx),
				save: (input, ctx) => store.saveWorkflow({ ...input, session }, ctx),
				enable: (input, ctx) => store.enableWorkflow({ ...input, session }, ctx),
				remove: (input, ctx) => store.removeWorkflow({ ...input, session }, ctx),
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
