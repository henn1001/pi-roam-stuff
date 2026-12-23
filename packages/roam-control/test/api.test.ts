import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	type FolderPath,
	idOf,
	ThingsList,
	until,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { type ModelId, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind } from "@earendil-works/pi-roam/v1/sessions";
import {
	owner,
	TEST_MODEL_PROVIDER,
	testHarness,
	testModelProvider,
	testServer,
} from "@earendil-works/pi-roam/v1/testing";
import { fauxAssistantMessage } from "@earendil-works/pi-roam/v1/worker";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

test("model selection validates before configuring and sending", { timeout: 120000 }, async () => {
	const server = await testServer({ plugins: [ROOT, TEST_MODEL_PROVIDER] }, context);
	let harness: Awaited<ReturnType<typeof testHarness>> | undefined;
	try {
		harness = await testHarness(server, { plugins: [], settings: "agent thing" }, context);
		const principal = await owner(server, context);
		const base = `http://127.0.0.1:${server.port}/x/henn1001.roam-control`;
		const headers = { Authorization: `Bearer ${server.token(principal)}`, "Content-Type": "application/json" };
		const list = async () =>
			(await (await fetch(`${base}/sessions`, { headers })).json()) as Array<{
				workspace: string;
				model: { model: string; provider: string; providerName: string; providerType: string; thinking: string };
			}>;
		const send = (model: string) =>
			fetch(`${base}/sessions/${harness!.session}/send`, {
				method: "POST",
				headers,
				body: JSON.stringify({ text: "hello", requestId: model, model }),
			});
		const before = (await list()).find((row) => row.workspace === harness!.workspace).model;
		assert.equal(before.model, "faux-1");
		assert.equal(before.providerType, "faux");
		let release!: () => void;
		let entered!: () => void;
		const running = new Promise<void>((resolve) => {
			entered = resolve;
		});
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		harness.respond([
			async () => {
				entered();
				await gate;
				return fauxAssistantMessage("done");
			},
			fauxAssistantMessage("done"),
		]);
		const active = harness.ask("hold", context);
		await running;
		try {
			for (const whenBusy of ["followUp", "steer"]) {
				const response = await fetch(`${base}/sessions/${harness.session}/send`, {
					method: "POST",
					headers,
					body: JSON.stringify({
						text: whenBusy,
						requestId: `busy-${whenBusy}`,
						whenBusy,
						model: "faux-thinking:high",
					}),
				});
				assert.equal(response.status, 200);
				assert.equal((await list()).find((row) => row.workspace === harness!.workspace).model.thinking, "high");
			}
		} finally {
			release();
		}
		await active;
		assert.equal((await send("no-such-model")).status, 400);
		assert.equal((await list()).find((row) => row.workspace === harness!.workspace).model.model, "faux-thinking");
		assert.equal((await send("faux-thinking:high")).status, 200);
		const after = (await list()).find((row) => row.workspace === harness!.workspace).model;
		assert.equal(after.model, "faux-thinking");
		assert.equal(after.thinking, "high");
		assert.equal((await send("faux-1:high")).status, 400);
		assert.deepEqual((await list()).find((row) => row.workspace === harness!.workspace).model, after);
		for (const selection of [
			"faux-thinking",
			`faux/faux-thinking:low`,
			`faux/faux-thinking`,
			`faux/faux-thinking:high`,
		]) {
			assert.equal((await send(selection)).status, 200, selection);
		}
		const selected = (await list()).find((row) => row.workspace === harness!.workspace).model;
		assert.equal(selected.thinking, "high");
		const noOption = await fetch(`${base}/sessions/${harness!.session}/send`, {
			method: "POST",
			headers,
			body: JSON.stringify({ text: "hello", requestId: "no-option", whenBusy: "steer" }),
		});
		assert.equal(noOption.status, 200);
		assert.deepEqual((await list()).find((row) => row.workspace === harness!.workspace).model, selected);
		assert.equal((await send(`${before.provider}/faux-thinking:high`)).status, 400);
		assert.equal((await send(`${before.providerName}/faux-thinking:high`)).status, 400);
		await server.host.root(async (ctx) => {
			const agents = await ctx.get(ThingsList, { workspace: harness!.workspace, kind: AgentKind.name, from: "" });
			const rows = await agents.list.watch(ctx);
			const row = rows.value.rows.findLast((entry) => entry.from === null && !entry.hidden)!;
			await rows.stop();
			const agent = await ctx.get(AgentKind.contract, {
				workspace: harness!.workspace,
				thing: idOf(AgentKind, row),
			});
			await withTicks(agent, "configure")!.setModel({ model: null }, ctx);
		}, context);
		assert.equal((await list()).find((row) => row.workspace === harness!.workspace).model.provider, before.provider);
		await server.host.root(async (ctx) => {
			const agents = await ctx.get(ThingsList, { workspace: harness!.workspace, kind: AgentKind.name, from: "" });
			const rows = await agents.list.watch(ctx);
			const row = rows.value.rows.findLast((entry) => entry.from === null && !entry.hidden)!;
			await rows.stop();
			const agent = await ctx.get(AgentKind.contract, {
				workspace: harness!.workspace,
				thing: idOf(AgentKind, row),
			});
			await withTicks(agent, "configure")!.setModel({ conversation: agent.main.value!, model: null }, ctx);
		}, context);
		assert.equal((await list()).find((row) => row.workspace === harness!.workspace).model, null);
		assert.equal((await send(`faux/faux-thinking`)).status, 400);
		assert.equal((await list()).find((row) => row.workspace === harness!.workspace).model, null);
		const retry = (model: string) =>
			fetch(`${base}/sessions/${harness!.session}/send`, {
				method: "POST",
				headers,
				body: JSON.stringify({ text: "retry", requestId: "same-id", model }),
			});
		assert.equal((await retry(`faux/faux-thinking:high`)).status, 200);
		assert.equal((await retry(`faux/faux-1:off`)).status, 200);
		assert.equal((await list()).find((row) => row.workspace === harness!.workspace).model.model, "faux-1");
		const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
		const parentProvider = await testModelProvider(server, { workspace: pi, by: principal }, context);
		const projectIds = await server.host.root(async (ctx) => {
			const things = await ctx.get(Things, {});
			const by = { kind: "person" as const, person: principal.person };
			const choice = { provider: parentProvider, model: "faux-1" as ModelId, thinking: "off" as const };
			const parent = await makeWorkspace(
				things,
				Project,
				{ workspace: pi, name: "Parent", input: { folder: server.home as FolderPath, model: choice }, by },
				ctx,
			);
			const inherited = await makeWorkspace(
				things,
				Project,
				{ workspace: parent.workspace, name: "Inherited", input: { folder: server.home as FolderPath }, by },
				ctx,
			);
			const overridden = await makeWorkspace(
				things,
				Project,
				{
					workspace: parent.workspace,
					name: "Override",
					input: {
						folder: server.home as FolderPath,
						model: { ...choice, model: "faux-thinking" as ModelId, thinking: "high" },
					},
					by,
				},
				ctx,
			);
			const empty = await makeWorkspace(
				things,
				Project,
				{
					workspace: parent.workspace,
					name: "Empty",
					input: { folder: server.home as FolderPath, model: null },
					by,
				},
				ctx,
			);
			return {
				parent: parent.workspace,
				inherited: inherited.workspace,
				overridden: overridden.workspace,
				empty: empty.workspace,
			};
		}, context);
		const projects = (await (await fetch(`${base}/projects`, { headers })).json()) as Array<{
			workspace: string;
			model: { model: string; provider: string; providerName: string; providerType: string; thinking: string };
		}>;
		assert.equal(projects.find((row) => row.workspace === projectIds.parent).model.model, "faux-1");
		assert.equal(projects.find((row) => row.workspace === projectIds.parent).model.providerType, "faux");
		assert.equal(projects.find((row) => row.workspace === projectIds.inherited).model.model, "faux-1");
		assert.equal(projects.find((row) => row.workspace === projectIds.overridden).model.model, "faux-thinking");
		assert.equal(projects.find((row) => row.workspace === projectIds.empty).model, null);
		const duplicate = await testModelProvider(
			server,
			{ workspace: harness.workspace, by: principal, name: before.providerName },
			context,
		);
		await server.host.root(async (ctx) => {
			const catalog = await ctx.get(SessionModels, { workspace: harness!.workspace, agents: "own" });
			await until(catalog.providers, (providers) => providers.includes(duplicate), ctx);
		}, context);
		assert.equal((await send("faux-thinking:high")).status, 400);
		assert.equal((await send(`${before.providerName}/faux-thinking:high`)).status, 400);
		assert.equal((await send(`faux/faux-thinking:high`)).status, 400);
		assert.equal((await send(`${duplicate}/faux-thinking:high`)).status, 400);
	} finally {
		await harness?.close(context);
		await server.close(context);
	}
});

test("configuration failure prevents send", async () => {
	const { configureThenSend } = await import("../server.ts");
	let sent = false;
	const failure = new Error("configure failed");
	await assert.rejects(
		configureThenSend(
			async () => {
				throw failure;
			},
			async () => {
				sent = true;
			},
		),
		(error) => error === failure,
	);
	assert.equal(sent, false);
});

test("send failure leaves successful configuration in place", async () => {
	const { configureThenSend } = await import("../server.ts");
	let selected = "old";
	const failure = new Error("send failed");
	await assert.rejects(
		configureThenSend(
			async () => {
				selected = "new";
				return "main";
			},
			async (conversation) => {
				assert.equal(conversation, "main");
				throw failure;
			},
		),
		(error) => error === failure,
	);
	assert.equal(selected, "new");
});
