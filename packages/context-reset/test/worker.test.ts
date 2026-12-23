import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	PI_WORKSPACE,
	sessionOf,
	uuidv7,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ControlPlugins } from "@earendil-works/pi-roam/v1/control";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ids,
	owner,
	person,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { ROOT_CONVERSATION_ID } from "@earendil-works/pi-roam/v1/worker";
import { Inspect } from "../../../test-fixtures/context-reset-inspect/own.ts";
import { CommandWorker } from "../../session-automation/command-contract.ts";
import { Gate } from "../../session-automation/test/fixtures/gate/contract.ts";
import { PromptWorker, type WorkflowDefinition, WorkflowSettings } from "../../session-automation/workflow.ts";
import { ContextReset } from "../own.ts";

import { resetSource } from "./source.ts";

const key = conversationKey(ROOT_CONVERSATION_ID);

test("reset is authorized and scoped to the session and key", { timeout: 120000 }, async (t) => {
	const root = await resetSource();
	t.after(() => rm(root, { recursive: true, force: true }));
	const server = await testServer({ plugins: [root], idleMs: 30000 }, context);
	try {
		const client = await server.client(await owner(server, context), context);
		const create = () =>
			client.root(
				async (ctx) => {
					const pi = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
					return (await pi.makeWorkspace!({ kind: SessionWorkspace.name, name: "Reset test", input: {} }, ctx))
						.workspace;
				},
				within("make session", context),
			);
		const workspaceA = await create();
		const workspaceB = await create();
		const a = sessionOf(workspaceA);
		const b = sessionOf(workspaceB);
		const viewer = await server.client(
			await person(server, { name: "Viewer", in: [workspaceA], role: "viewer" }, context),
			context,
		);
		const read = (session: typeof a) =>
			client.root(
				async (ctx) => {
					const remote = await ctx.get(Inspect, { session });
					return (await withTicks(remote, "configure")!.read(ctx)) as {
						entries: { kind: string; model?: unknown }[];
						submissions: unknown[];
					};
				},
				within("inspect", context),
			);
		const nonMain = (await client.root(
			async (ctx) => {
				const remote = await ctx.get(Inspect, { session: a });
				return await withTicks(remote, "configure")!.create(ctx);
			},
			within("create non-main conversation", context),
		)) as typeof key;
		const readNonMain = () =>
			client.root(
				async (ctx) => {
					const remote = await ctx.get(Inspect, { session: a });
					return await withTicks(remote, "configure")!.conversation({ conversation: nonMain }, ctx);
				},
				within("inspect non-main", context),
			);
		const beforeA = await read(a);
		const beforeB = await read(b);
		const beforeNonMain = await readNonMain();
		await assert.rejects(
			client.root(
				async (ctx) => {
					const remote = await ctx.get(ContextReset, { session: a });
					await withTicks(remote, "configure")!.reset({ conversation: nonMain }, ctx);
				},
				within("non-main reset", context),
			),
			/not the session's main conversation/,
		);
		assert.deepEqual(await readNonMain(), beforeNonMain);
		await viewer.root(
			async (ctx) => {
				const remote = await ctx.get(ContextReset, { session: a });
				assert.equal(withTicks(remote, "configure"), undefined);
				assert.equal(remote.reset, undefined);
			},
			within("viewer reset", context),
		);
		await assert.rejects(
			client.root(
				async (ctx) => {
					const remote = await ctx.get(ContextReset, { session: a });
					await withTicks(remote, "configure")!.reset({ conversation: "999999" as typeof key }, ctx);
				},
				within("missing reset", context),
			),
		);
		assert.deepEqual(await read(a), beforeA);
		assert.deepEqual(await read(b), beforeB);
		const result = await client.root(
			async (ctx) => {
				const remote = await ctx.get(ContextReset, { session: a });
				return withTicks(remote, "configure")!.reset({ conversation: key }, ctx);
			},
			within("owner reset", context),
		);
		assert.equal(result, "placed");
		const resets = (await read(a)).entries.filter((entry) => entry.kind === "pi.reset");
		assert.equal(resets.length, 1);
		assert.match(
			JSON.stringify(resets[0]),
			/This conversation’s context was reset\. Earlier messages remain available through the conversation history search and read tools\. Consult them when needed\./,
		);
		assert.deepEqual(await read(b), beforeB);
		assert.deepEqual(await readNonMain(), beforeNonMain);

		const note =
			"This conversation’s context was reset. Earlier messages remain available through the conversation history search and read tools. Consult them when needed.";
		await client.root(
			async (ctx) => {
				const remote = await ctx.get(Inspect, { session: b });
				await withTicks(remote, "configure")!.legacyReset({ note }, ctx);
			},
			within("legacy reset", context),
		);
		const baseline = (await read(b)).entries.find((entry) => entry.kind === "pi.reset")!;
		// Entry IDs and timestamps are assigned independently; compare the reset's model and head semantics.
		const shape = (entry: typeof baseline) => {
			const value = entry as unknown as {
				id: number;
				kind: string;
				head: number;
				model: { role: string; content: string; timestamp: number }[];
			};
			assert.equal(value.head, value.id);
			assert.equal(typeof value.model[0]!.timestamp, "number");
			return { kind: value.kind, model: value.model.map(({ role, content }) => ({ role, content })) };
		};
		assert.deepEqual(shape(resets[0]!), shape(baseline));
		assert.deepEqual(server.errors, []);
	} finally {
		await server.close(context);
	}
});

test("admits a standalone reset while busy, using the effective note", { timeout: 30000 }, async (t) => {
	const root = await resetSource(true);
	t.after(() => rm(root, { recursive: true, force: true }));
	const gate = fileURLToPath(new URL("../../session-automation/test/fixtures/gate/", import.meta.url));
	const server = await testServer({ sharedRoot: root, plugins: [TEST_MODEL_PROVIDER, gate], idleMs: 30000 }, context);
	t.after(() => server.close(context));
	const who = await owner(server, context);
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const provider = await testModelProvider(server, { workspace: pi, by: who, script: ["Active answer"] }, context);
	const session = await server.host.root(
		async (ctx) =>
			sessionOf(
				(
					await makeWorkspace(
						await ctx.get(Things, {}),
						SessionWorkspace,
						{
							workspace: pi,
							name: "Scheduled reset",
							input: { model: { provider, model: ids.model("faux-1"), thinking: "off" }, location: null },
							by: { kind: "person", person: who.person },
						},
						ctx,
					)
				).workspace,
			),
		context,
	);
	const client = await server.client(who, context);
	const conversation = (await server.host.root(
		async (ctx) => (await ctx.get(PromptWorker, { session })).main({}, ctx),
		context,
	))!;
	const command = { id: "henn1001.context-reset.reset", version: 1 };
	const definition: WorkflowDefinition = {
		name: "A scheduled reset",
		trigger: { kind: "delay", minutes: 1 },
		action: { kind: "command", command },
	};
	await client.root(
		async (ctx) => {
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			assert.ok((await settings.commands({}, ctx)).some(({ label }) => label === "Reset context"));
			await assert.rejects(settings.save({ definition }, ctx), /confirm unattended Reset context/);
			await assert.rejects(
				settings.save(
					{
						definition: {
							...definition,
							action: { kind: "command", command: { ...command, argument: "other note" } },
						},
						confirmed: true,
					},
					ctx,
				),
				/invalid arguments/,
			);
			assert.deepEqual(await settings.list({}, ctx), []);
			const feed = withTicks(await ctx.get(AgentConversation, { session, conversation }), "send")!;
			await feed.submit({ parts: ["Keep the worker busy"], whenBusy: "followUp", requestId: uuidv7() }, ctx);
		},
		within("reset configuration and active run", context),
	);
	await server.host.root(async (ctx) => {
		await (await ctx.get(Gate, { session })).wait({}, within("active run held", ctx));
		const worker = await ctx.get(CommandWorker, { session });
		assert.equal(
			(await worker.dispatch({ conversation, command: { ...command, argument: "other note" } }, ctx)).outcome,
			"failed",
		);
	}, context);
	const read = () =>
		client.root(
			async (ctx) =>
				(await withTicks(await ctx.get(Inspect, { session }), "configure")!.read(ctx)) as {
					entries: { kind: string; model?: unknown }[];
					submissions: { type: string; status: string }[];
				},
			within("read reset target", context),
		);
	const schedule = await client.root(
		async (ctx) => {
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			const saved = await settings.save({ definition, confirmed: true }, ctx);
			assert.equal(saved.enabled, false);
			const now = Date.now.bind(Date);
			t.mock.method(Date, "now", () => now() + 61_000);
			await settings.enable({ schedule: saved.schedule, enabled: true }, ctx);
			for (;;) {
				ctx.abortSignal?.throwIfAborted();
				const [row] = await settings.list({}, ctx);
				if (row?.outcome !== undefined) {
					assert.equal(row.outcome, "accepted", row.message);
					assert.equal(row.nextAt, 0);
					return row.schedule;
				}
				await new Promise((resolve) => setTimeout(resolve, 50));
			}
		},
		within("queued reset admission", context),
	);
	const pending = await read();
	assert.equal(
		pending.entries.some(({ kind }) => kind === "pi.reset"),
		false,
	);
	assert.equal(pending.submissions.filter(({ type, status }) => type === "write" && status === "queued").length, 1);
	await server.host.root(async (ctx) => (await ctx.get(Gate, { session })).unblock({}, ctx), context);
	for (let elapsed = 0; ; elapsed += 50) {
		const { entries } = await read();
		const resets = entries.filter(({ kind }) => kind === "pi.reset");
		if (resets.length > 0) {
			assert.equal(resets.length, 1);
			assert.match(JSON.stringify(resets[0]), /This conversation’s context was reset/);
			assert.equal(entries.filter(({ kind }) => kind === "pi.assistant").length, 1);
			break;
		}
		assert.ok(elapsed < 5000, "accepted reset was not placed after the run");
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	const idleDefinition: WorkflowDefinition = {
		...definition,
		name: "One reset per idle period",
		trigger: { kind: "idle", minutes: 1 },
	};
	const idleSchedule = await client.root(async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		const { schedule } = await settings.save({ definition: idleDefinition, confirmed: true }, ctx);
		await settings.enable({ schedule, enabled: true }, ctx);
		return schedule;
	}, context);
	const waitForIdleCheck = () =>
		client.root(
			async (ctx) => {
				const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
				for (;;) {
					ctx.abortSignal?.throwIfAborted();
					const row = (await settings.list({}, ctx)).find(({ schedule }) => schedule === idleSchedule)!;
					if (row.nextAt > Date.now() && !row.inFlight) return row;
					await new Promise((resolve) => setTimeout(resolve, 50));
				}
			},
			within("idle reset check", context),
		);
	const wall = Date.now.bind(Date);
	let offset = 0;
	t.mock.method(Date, "now", () => wall() + offset);
	const advanceIdle = async (ms: number) => {
		offset += ms;
		await server.host.root(async (ctx) => (await ctx.get(Gate, { session })).advanceIdleClock({ ms }, ctx), context);
		await client.root(async (ctx) => {
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			await settings.save({ schedule: idleSchedule, definition: idleDefinition }, ctx);
		}, context);
		return waitForIdleCheck();
	};
	assert.equal((await waitForIdleCheck()).outcome, undefined);
	assert.equal((await advanceIdle(61_000)).outcome, "accepted");
	assert.equal((await read()).entries.filter(({ kind }) => kind === "pi.reset").length, 2);
	await advanceIdle(180_000);
	assert.equal((await read()).entries.filter(({ kind }) => kind === "pi.reset").length, 2);
	await client.root(async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		await settings.remove({ schedule: idleSchedule }, ctx);
	}, context);

	await client.root(
		async (ctx) => {
			const off = await (await ctx.get(ControlPlugins, {})).switch(
				{ plugins: ["henn1001.context-reset"], on: false },
				ctx,
			);
			assert.equal(off.kind, "delivered");
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			assert.deepEqual(
				(await settings.commands({}, ctx)).map(({ label }) => label),
				["Compact context"],
			);
			assert.deepEqual((await settings.list({}, ctx))[0]?.definition.action, definition.action);
			await assert.rejects(settings.save({ definition, confirmed: true }, ctx), /command is unavailable/);
			const replacement: WorkflowDefinition = { ...definition, action: { kind: "prompt", prompt: "Check status" } };
			assert.deepEqual(
				(await settings.save({ schedule, definition: replacement }, ctx)).definition.action,
				replacement.action,
			);
			await settings.remove({ schedule }, ctx);
		},
		within("disable only Context Reset", context),
	);
});
