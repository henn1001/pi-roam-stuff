import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	sessionOf,
	until,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeThing, makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner, person, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Inspect } from "../../../test-fixtures/context-reset-inspect/own.ts";
import { ContextReset } from "../own.ts";
import { DEFAULT_NOTE, ResetSettings } from "../settings.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const INSPECT = fileURLToPath(new URL("../../../test-fixtures/context-reset-inspect/", import.meta.url));

test("reset note inherits global, project and session settings", { timeout: 120000 }, async () => {
	const server = await testServer({ plugins: [ROOT, INSPECT], idleMs: 30000 }, context);
	try {
		const who = await owner(server, context);
		const client = await server.client(who, context);
		const { global, project, other, sessionA, sessionB, sessionC, seed } = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const global = await things.pi({}, ctx);
			const by = { kind: "person" as const, person: who.person };
			const project = (
				await makeWorkspace(
					things,
					Project,
					{ workspace: global, name: "Project A", input: { folder: server.home }, by },
					ctx,
				)
			).workspace;
			const other = (
				await makeWorkspace(
					things,
					Project,
					{ workspace: global, name: "Project B", input: { folder: server.home }, by },
					ctx,
				)
			).workspace;
			const session = async (workspace: WorkspaceId) =>
				(
					await makeWorkspace(
						things,
						SessionWorkspace,
						{
							workspace,
							name: "Session",
							input: { location: null },
							by,
						},
						ctx,
					)
				).workspace;
			const sessionA = await session(project),
				sessionB = await session(project),
				sessionC = await session(other);
			const one = await ctx.get(OneThing, { kind: ResetSettings.name });
			const seed = await until(one.thing, (thing) => thing !== "", ctx);
			return { global, project, other, sessionA, sessionB, sessionC, seed };
		}, context);
		const make = (workspace: WorkspaceId, note: string) =>
			server.host.root(async (ctx) => {
				const things = await ctx.get(Things, {});
				return (
					await makeThing(
						things,
						ResetSettings,
						{ workspace, name: "Context reset", input: { note }, by: { kind: "person", person: who.person } },
						ctx,
					)
				).thing;
			}, context);
		const effective = (workspace: WorkspaceId) =>
			client.root(async (ctx) => {
				const inspector = withTicks(await ctx.get(Inspect, { session: sessionOf(workspace) }), "configure")!;
				return (await inspector.effective(ctx)) as { thing: string; note: string } | null;
			}, context);
		const waitFor = async (workspace: WorkspaceId, note: string) => {
			for (let i = 0; i < 100; i++) {
				if ((await effective(workspace))?.note === note) return;
				await new Promise((resolve) => setTimeout(resolve, 100));
			}
			assert.fail(`setting ${note} did not reach ${workspace}`);
		};
		const reset = (workspace: WorkspaceId) =>
			client.root(async (ctx) => {
				const remote = withTicks(await ctx.get(ContextReset, { session: sessionOf(workspace) }), "configure")!;
				assert.equal(await remote.reset({ conversation: "1" as never }, ctx), "placed");
				const inspector = withTicks(await ctx.get(Inspect, { session: sessionOf(workspace) }), "configure")!;
				const state = (await inspector.read(ctx)) as { entries: { kind: string; model?: { content: string }[] }[] };
				return state.entries.find((entry) => entry.kind === "pi.reset")!.model![0]!.content;
			}, context);
		await Promise.all([sessionA, sessionB, sessionC].map((session) => waitFor(session, DEFAULT_NOTE)));
		assert.equal(await reset(sessionA), DEFAULT_NOTE);
		await client.root(async (ctx) => {
			const setting = withTicks(await ctx.get(ResetSettings.contract, { workspace: global, thing: seed }), "edit")!;
			await setting.set({ note: "Global note" }, ctx);
		}, context);
		await Promise.all([sessionA, sessionB, sessionC].map((session) => waitFor(session, "Global note")));
		const projectSetting = await make(project, "Project note");
		await Promise.all([sessionA, sessionB].map((session) => waitFor(session, "Project note")));
		const sessionSetting = await make(sessionA, "Session note");
		await waitFor(sessionA, "Session note");
		assert.equal(await reset(sessionA), "Session note");
		assert.equal(await reset(sessionB), "Project note");
		assert.equal(await reset(sessionC), "Global note");
		const viewer = await server.client(
			await person(server, { name: "Viewer", in: [sessionA], role: "viewer" }, context),
			context,
		);
		await viewer.root(async (ctx) => {
			const setting = await ctx.get(ResetSettings.contract, { workspace: sessionA, thing: sessionSetting });
			assert.equal(withTicks(setting, "edit"), undefined);
			const workspace = await ctx.get(Workspace, { workspace: sessionA });
			assert.equal(workspace.makeThing, undefined);
		}, context);
		await client.root(async (ctx) => {
			const workspace = await ctx.get(Workspace, { workspace: sessionA });
			await withTicks(workspace, "move")!.removeThing({ thing: sessionSetting }, ctx);
		}, context);
		await waitFor(sessionA, "Project note");
		assert.equal(await reset(sessionA), "Project note");
		await client.root(async (ctx) => {
			const workspace = await ctx.get(Workspace, { workspace: project });
			await withTicks(workspace, "move")!.removeThing({ thing: projectSetting }, ctx);
		}, context);
		await waitFor(sessionA, "Global note");
		assert.equal(await reset(sessionA), "Global note");
		await client.root(async (ctx) => {
			const workspace = await ctx.get(Workspace, { workspace: sessionA });
			await withTicks(workspace, "hide")!.hideThing({ thing: seed, shown: false }, ctx);
		}, context);
		for (let i = 0; i < 100 && (await effective(sessionA)) !== null; i++)
			await new Promise((resolve) => setTimeout(resolve, 100));
		assert.equal(await effective(sessionA), null);
		const state = () =>
			client.root(async (ctx) => {
				const inspector = withTicks(await ctx.get(Inspect, { session: sessionOf(sessionA) }), "configure")!;
				return inspector.read(ctx);
			}, context);
		const beforeRefusal = await state();
		await assert.rejects(reset(sessionA), /reset message is unavailable/);
		assert.deepEqual(await state(), beforeRefusal);
		await client.root(async (ctx) => {
			const workspace = await ctx.get(Workspace, { workspace: sessionA });
			await withTicks(workspace, "hide")!.hideThing({ thing: seed, shown: true }, ctx);
		}, context);
		await waitFor(sessionA, "Global note");
		assert.ok(global && other);
		assert.deepEqual(server.errors, []);
	} finally {
		await server.close(context);
	}
});
