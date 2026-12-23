import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, PI_WORKSPACE, sessionOf, Workspace } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ids, owner, person, testServer, thingsStore, within } from "@earendil-works/pi-roam/v1/testing";
import { Launcher, LauncherSettings, LauncherSettingsKind } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const list = [{ id: "files", label: "Files", executable: "/bin/true", args: ["{folder}"] }];

test("only the Pi owner can save launcher settings, and the list survives restart", async () => {
	let server = await testServer({ plugins: [ROOT] }, context);
	try {
		const { pi } = await thingsStore(server.host, context);
		const guest = await person(server, { name: "Guest", in: [pi], role: "admin" }, context);
		const denied = await server.client(guest, context);
		await assert.rejects(
			denied.root(
				async (ctx) => {
					const settings = await ctx.get(LauncherSettings, { workspace: pi });
					await settings.save({ list: [] }, ctx);
				},
				within("non-owner write", context),
			),
			/owner's only/,
		);
		const client = await server.client(await owner(server, context), context);
		await client.root(
			async (ctx) => {
				const settings = await ctx.get(LauncherSettings, { workspace: pi });
				assert.equal((await settings.read(ctx)).saved.list, null);
				await settings.save({ list, useFile: false }, ctx);
				await assert.rejects(settings.save({ list: [...list, ...list] }, ctx), /Invalid app launcher entry/);
				assert.deepEqual((await settings.read(ctx)).saved, { list, useFile: false });
			},
			within("save launcher settings", context),
		);
		server = await server.restart(context);
		const restarted = await server.client(await owner(server, context), context);
		await restarted.root(
			async (ctx) => {
				const settings = await ctx.get(LauncherSettings, { workspace: pi });
				assert.deepEqual((await settings.read(ctx)).saved, { list, useFile: false });
			},
			within("read launcher settings after restart", context),
		);
	} finally {
		await server.close(context);
	}
});

test("launch re-resolves session and project sources and still checks session access", async (t) => {
	const server = await testServer({ plugins: [ROOT] }, context);
	t.after(() => server.close(context));
	const oldConfig = process.env.XDG_CONFIG_HOME;
	process.env.XDG_CONFIG_HOME = server.home;
	t.after(() => {
		if (oldConfig === undefined) delete process.env.XDG_CONFIG_HOME;
		else process.env.XDG_CONFIG_HOME = oldConfig;
	});
	const config = join(server.home, "pi", "app-launcher.json");
	await mkdir(join(server.home, "pi"), { recursive: true });
	await writeFile(config, JSON.stringify([{ ...list[0], id: "host", label: "Host" }]));
	const client = await server.client(await owner(server, context), context);
	const project = await client.root(
		async (ctx) => {
			const root = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
			return (await root.makeWorkspace!({ kind: Project.name, name: "Demo", input: { folder: server.home } }, ctx))
				.workspace;
		},
		within("make test project", context),
	);
	const guest = await person(server, { name: "Project admin", in: [project], role: "admin" }, context);
	const denied = await server.client(guest, context);
	await assert.rejects(
		denied.root(
			async (ctx) => {
				const projectRef = await ctx.get(Workspace, { workspace: project });
				await projectRef.makeThing!({ kind: LauncherSettingsKind.name, name: "App launcher", input: {} }, ctx);
			},
			within("non-owner override", context),
		),
		/Only the Pi owner/,
	);
	await client.root(
		async (ctx) => {
			const projectRef = await ctx.get(Workspace, { workspace: project });
			await projectRef.makeThing!({ kind: LauncherSettingsKind.name, name: "App launcher", input: {} }, ctx);
			const { workspace: session } = await projectRef.makeWorkspace!(
				{ kind: SessionWorkspace.name, name: "Review", input: {} },
				ctx,
			);
			const sessionRef = await ctx.get(Workspace, { workspace: session });
			await sessionRef.makeThing!({ kind: LauncherSettingsKind.name, name: "App launcher", input: {} }, ctx);
			const global = await ctx.get(LauncherSettings, { workspace: PI_WORKSPACE });
			const projectSettings = await ctx.get(LauncherSettings, { workspace: project });
			const sessionSettings = await ctx.get(LauncherSettings, { workspace: session });
			const launcher = await ctx.get(Launcher, { session: sessionOf(session) });
			await global.save({ list }, ctx);
			assert.deepEqual(await launcher.list(ctx), [{ id: "host", label: "Host" }]);
			await projectSettings.save({ list: [] }, ctx);
			assert.deepEqual(await launcher.list(ctx), []);
			await sessionSettings.save({ list }, ctx);
			assert.deepEqual(await launcher.list(ctx), [{ id: "files", label: "Files" }]);
			await sessionSettings.save({ list: null }, ctx);
			await assert.rejects(launcher.launch({ id: "files" }, ctx), /no longer exists/);
			await projectSettings.save({ list: null, useFile: false }, ctx);
			assert.equal((await sessionSettings.read(ctx)).useFile, false);
			assert.deepEqual(await launcher.list(ctx), [{ id: "files", label: "Files" }]);
			await sessionSettings.save({ useFile: true }, ctx);
			assert.deepEqual(await launcher.list(ctx), [{ id: "host", label: "Host" }]);
			await writeFile(config, "not JSON");
			await assert.rejects(launcher.list(ctx), /JSON/);
			await sessionSettings.save({ useFile: null }, ctx);
			assert.deepEqual(await launcher.list(ctx), [{ id: "files", label: "Files" }]);
			const missing = await ctx.get(Launcher, { session: ids.session("missing") });
			await assert.rejects(missing.launch({ id: "files" }, ctx), /session access denied/);
		},
		within("check scoped launch settings", context),
	);
});
