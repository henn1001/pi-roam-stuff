import { method, nul, obj, union, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { Entries, SavedScope, ScopeEdit } from "./own.ts";
import { appLauncher } from "./plugin.ts";

/** Keep the original document unchanged so existing saved Global lists remain available. */
export const SavedLaunchers = appLauncher.document("launchers", {
	schema: obj({ list: union([Entries, nul()]) }),
	version: 1,
	persist: true,
	checkpointWhen: () => true,
	initial: () => ({ list: null }),
});

/** A document keyed by workspace; no client or repository can supply an executable to the launcher. */
export const WorkspaceSettings = appLauncher.document("workspace-settings", {
	schema: SavedScope,
	keyed: true,
	version: 1,
	persist: true,
	checkpointWhen: () => true,
	initial: () => ({ list: null, useFile: null }),
});

export const SettingsStore = appLauncher.local("settings-store", {
	version: 1,
	params: {},
	members: {
		read: method(WorkspaceId, SavedScope),
		save: method(obj({ workspace: WorkspaceId, edit: ScopeEdit }), nul()),
		remove: method(WorkspaceId, nul()),
	},
});
