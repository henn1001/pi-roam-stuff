import {
	admin,
	arr,
	bool,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	Server,
	SessionId,
	str,
	type Static,
	union,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Entry, SOURCE_ORDER } from "./entries.ts";
import { messages } from "./messages.ts";
import { appLauncher } from "./plugin.ts";

/** An owner-only launcher for one session. Entries are selected by id, never supplied by the page. */
export const Launcher = appLauncher.remote("launcher", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		list: method(undefined, arr(obj({ id: str(), label: str() }))),
		launch: method(obj({ id: str() }), nul()),
	},
});

export const Entries = arr(Entry);

export const LauncherSettingsKind = appLauncher.thing("settings", {
	version: 1,
	seed: { name: "App launcher", input: {} },
	make: { atLeast: admin, for: "people" },
	override: true,
	input: obj({}),
	ticks: { view: { label: messages.message("settings"), atLeast: admin, for: "people", gives: [] } },
});

export const Source = oneOf(...SOURCE_ORDER);
const scopeFields = { list: union([Entries, nul()]), useFile: union([bool(), nul()]) };
export const SavedScope = obj(scopeFields);
export const ScopeEdit = obj({ list: opt(scopeFields.list), useFile: opt(scopeFields.useFile) });
export type SavedScope = Static<typeof SavedScope>;

export const SettingsView = obj({
	scope: oneOf("session", "project", "global"),
	saved: SavedScope,
	useFile: bool(),
	filePath: str(),
	sources: arr(
		obj({
			source: Source,
			status: oneOf("active", "found", "absent", "excluded", "error", "blocked"),
			count: union([int(), nul()]),
		}),
	),
});
export type SettingsView = Static<typeof SettingsView>;

/** Owner-only access to the settings for an existing Global, Project or Session workspace. */
export const LauncherSettings = appLauncher.remote("scoped-settings", {
	version: 1,
	params: { workspace: WorkspaceId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		read: method(undefined, SettingsView),
		save: method(ScopeEdit, SettingsView),
	},
});
