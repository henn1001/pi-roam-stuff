import { callerKeyOf, defineFacet, forbidden, PI_WORKSPACE, until } from "@earendil-works/pi-roam/v1";
import { ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
	admitOwner,
	callerKey,
	callerOf,
	OneThing,
	OwnerAccess,
	SessionAccess,
	thingServer,
} from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import { validateEntries } from "./entries.ts";
import { entries, launch } from "./launch.ts";
import { Launcher, LauncherSettings, LauncherSettingsKind } from "./own.ts";
import { launcherScopes, settingsView } from "./scopes.ts";
import { SavedLaunchers, SettingsStore, WorkspaceSettings } from "./settings-store.ts";

export default defineFacet((host) => {
	thingServer(host, LauncherSettingsKind, {
		implement: () => ({}),
		making: async ({ by, workspace }, ctx) => {
			const caller = callerOf(by);
			// The server seeds Global. A person making an override must be the Pi owner, not just a workspace admin.
			if (caller.kind === "server") return;
			const access = await ctx.get(OwnerAccess, { callerKey: callerKeyOf(caller) });
			if (!(await until(access.owner, (value) => value !== undefined, ctx)))
				throw forbidden("Only the Pi owner can create launcher settings");
			await launcherScopes(workspace, ctx);
		},
		workspaceGone: async (workspace, ctx) => {
			await (await ctx.get(SettingsStore, {})).remove(workspace, ctx);
		},
	});
	host.serve(SettingsStore, (_params, self) => {
		const global = self.document(SavedLaunchers);
		const scoped = self.document(WorkspaceSettings);
		return {
			read: async (workspace, ctx) => {
				const saved = await scoped.get(workspace, ctx);
				return {
					list: workspace === PI_WORKSPACE ? global.value.list : (saved?.list ?? null),
					useFile: saved?.useFile ?? null,
				};
			},
			save: async ({ workspace, edit }, ctx) => {
				const list = edit.list == null ? edit.list : validateEntries(edit.list);
				if (workspace === PI_WORKSPACE && list !== undefined)
					await global.change((draft) => {
						draft.list = list;
					}, ctx);
				if (edit.useFile !== undefined || (workspace !== PI_WORKSPACE && list !== undefined)) {
					await scoped.change(
						workspace,
						(draft) => {
							if (workspace !== PI_WORKSPACE && list !== undefined) draft.list = list;
							if (edit.useFile !== undefined) draft.useFile = edit.useFile;
						},
						ctx,
					);
				}
				return null;
			},
			remove: async (workspace, ctx) => {
				await scoped.retire(workspace, ctx);
				return null;
			},
		};
	});
	host.serve(
		LauncherSettings,
		({ workspace }) => ({
			read: async (ctx) => settingsView(await launcherScopes(workspace, ctx)),
			save: async (edit, ctx) => {
				const { scope } = await launcherScopes(workspace, ctx);
				await (await ctx.get(SettingsStore, {})).save(
					{ workspace: scope === "global" ? PI_WORKSPACE : workspace, edit },
					ctx,
				);
				return settingsView(await launcherScopes(workspace, ctx));
			},
		}),
		{ admit: admitOwner },
	);
	host.serve(
		Launcher,
		({ session }) => ({
			list: async (ctx) =>
				(await entries(await launcherScopes(session, ctx))).map(({ id, label }) => ({ id, label })),
			launch: async ({ id }, ctx) => {
				const access = await ctx.get(SessionAccess, { session, callerKey: callerKey(ctx.principal!) });
				try {
					const answer = await until(access.answer, (value) => value !== undefined, ctx);
					if (answer === null) throw forbidden("app-launcher: session access denied");
					const entry = (await entries(await launcherScopes(session, ctx))).find((value) => value.id === id);
					if (!entry) throw new Error("The configured application no longer exists");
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
