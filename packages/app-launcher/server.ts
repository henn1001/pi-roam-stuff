import { defineFacet, forbidden, until } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { admitOwner, callerKey, OneThing, SessionAccess } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { entries, launch } from "./launch.ts";
import { Launcher } from "./own.ts";

export default defineFacet((host) => {
	host.serve(
		Launcher,
		({ session }) => ({
			list: async () => (await entries()).map(({ id, label }) => ({ id, label })),
			launch: async ({ id }, ctx) => {
				const entry = (await entries()).find((value) => value.id === id);
				if (!entry) throw new Error("The configured application no longer exists");
				const access = await ctx.get(SessionAccess, { session, callerKey: callerKey(ctx.principal!) });
				try {
					const answer = await until(access.answer, (value) => value !== undefined, ctx);
					if (answer === null) throw forbidden("app-launcher: session access denied");
					const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: answer.agentThing });
					try {
						const location = await until(agent.location, (value) => value !== undefined, ctx);
						const device = await ctx.get(OneThing, { kind: ThisDevice.name });
						try {
							const deviceId = await until(device.thing, (value) => value !== undefined, ctx);
							if (!location) throw new Error("The session has no working folder");
							if (!deviceId || location.machine !== deviceId)
								throw new Error("The session does not work on the Pi host");
							await launch(entry, location.folder);
						} finally {
							device.release();
						}
					} finally {
						agent.release();
					}
				} finally {
					access.release();
				}
				return null;
			},
		}),
		{ admit: admitOwner },
	);
});
