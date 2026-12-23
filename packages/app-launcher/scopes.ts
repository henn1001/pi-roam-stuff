import {
	type Ctx,
	forbidden,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	type Reference,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { configPath, fileEntries, readSource } from "./launch.ts";
import { SOURCE_ORDER } from "./entries.ts";
import type { SavedScope, SettingsView } from "./own.ts";
import { SettingsStore } from "./settings-store.ts";

type Context = Ctx<PiRoamPrincipal>;

/** Read the real workspace chain, not a path or a project ID supplied by the page. */
export async function launcherScopes(workspace: WorkspaceId, ctx: Context) {
	const store = await ctx.get(SettingsStore, {});
	const global = await store.read(PI_WORKSPACE, ctx);
	const projects: SavedScope[] = [];
	let session: SavedScope | undefined;
	let scope: SettingsView["scope"] | undefined;
	let next: WorkspaceId | null = workspace;
	while (next !== null && next !== PI_WORKSPACE) {
		const ref: Reference<typeof Workspace> = await ctx.get(Workspace, { workspace: next });
		try {
			const info = await until(ref.info, (value) => value !== undefined, ctx);
			if (next === workspace) {
				scope =
					info.parent === null
						? "global"
						: info.kind === SessionWorkspace.name
							? "session"
							: info.kind === Project.name
								? "project"
								: undefined;
				if (!scope || !info.present) throw forbidden("App launcher settings are not available in this workspace");
			}
			if (info.kind === Project.name) projects.push(await store.read(next, ctx));
			else if (info.kind === SessionWorkspace.name) session = await store.read(next, ctx);
			next = info.parent;
		} finally {
			ref.release();
		}
	}
	const useFile =
		session?.useFile ?? projects.find((project) => project.useFile !== null)?.useFile ?? global.useFile ?? true;
	return {
		scope: scope ?? ("global" as const),
		saved: session ?? projects[0] ?? global,
		useFile,
		session: session?.list,
		project: projects.find((project) => project.list !== null)?.list ?? (projects.length ? null : undefined),
		file: () => (useFile ? fileEntries() : Promise.resolve(null)),
		global: global.list,
	};
}

/** The editor also reports shadowed sources without letting their read errors block editing. */
export async function settingsView(scopes: Awaited<ReturnType<typeof launcherScopes>>): Promise<SettingsView> {
	const { scope, saved, useFile } = scopes;
	const sources: SettingsView["sources"] = [];
	let resolved = false;
	for (const source of SOURCE_ORDER) {
		if ((source === "session" && scope !== "session") || (source === "project" && scope === "global")) continue;
		if (source === "file" && !useFile) {
			sources.push({ source, status: "excluded", count: null });
			continue;
		}
		try {
			const list = await readSource(scopes, source);
			sources.push({
				source,
				status: list == null ? "absent" : resolved ? "found" : "active",
				count: list?.length ?? null,
			});
			if (list != null) resolved = true;
		} catch (error) {
			if (source !== "file") throw error;
			sources.push({ source, status: resolved ? "error" : "blocked", count: null });
			resolved = true;
		}
	}
	return { scope, saved, useFile, filePath: configPath(), sources };
}
