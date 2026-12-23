import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { test } from "node:test";
import {
	BACKGROUND_CONTEXT as context,
	PI_WORKSPACE,
	sessionOf,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { ControlPlugins } from "@earendil-works/pi-roam/v1/control";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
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

test(
	"scheduled reset uses the same note, rejects a supplied note and returns the passive write receipt",
	{ timeout: 20000 },
	async (t) => {
		const root = await resetSource(true);
		t.after(() => rm(root, { recursive: true, force: true }));
		const server = await testServer({ sharedRoot: root }, context);
		t.after(() => server.close(context));
		const client = await server.client(await owner(server, context), context);
		const session = await client.root(async (ctx) => {
			const pi = await ctx.get(Workspace, { workspace: PI_WORKSPACE });
			return sessionOf(
				(await pi.makeWorkspace!({ kind: SessionWorkspace.name, name: "Scheduled reset", input: {} }, ctx))
					.workspace,
			);
		}, context);
		await client.root(
			async (ctx) => {
				const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
				assert.ok((await settings.commands({}, ctx)).some(({ label }) => label === "Reset context"));
				const definition: WorkflowDefinition = {
					name: "A scheduled reset",
					trigger: { kind: "delay", minutes: 1 },
					actions: [
						{ kind: "command", command: { id: "henn1001.context-reset.reset", version: 1 } },
						{ kind: "prompt", prompt: "Continue" },
					],
				};
				await assert.rejects(settings.save({ definition }, ctx), /confirm unattended Reset context/);
				await assert.rejects(
					settings.save(
						{
							definition: {
								...definition,
								actions: [
									{
										kind: "command",
										command: {
											id: "henn1001.context-reset.reset",
											version: 1,
											argument: "other note",
										},
									},
								],
							},
							confirmed: true,
						},
						ctx,
					),
					/invalid arguments/,
				);
				const saved = await settings.save({ definition, confirmed: true }, ctx);
				assert.equal(saved.enabled, false);
				const reversed = [...definition.actions].reverse();
				assert.deepEqual(
					(
						await settings.save(
							{ schedule: saved.schedule, definition: { ...definition, actions: reversed } },
							ctx,
						)
					).definition.actions,
					reversed,
				);
			},
			within("workflow reset confirmation", context),
		);
		await server.host.root(
			async (ctx) => {
				const worker = await ctx.get(CommandWorker, { session });
				const conversation = (await (await ctx.get(PromptWorker, { session })).main({}, ctx))!;
				const command = { id: "henn1001.context-reset.reset", version: 1 };
				assert.equal(
					await worker.dispatch({ conversation, command: { ...command, argument: "other note" } }, ctx),
					"failed",
				);
				const receipt = await worker.dispatch({ conversation, command }, ctx);
				assert.equal(typeof receipt, "object");
				if (typeof receipt !== "object") throw new Error(receipt);
				assert.equal(await worker.reconcile({ conversation, receipt }, ctx), "applied");
			},
			within("scheduled reset receipt", context),
		);
		await client.root(async (ctx) => {
			const { entries } = (await withTicks(await ctx.get(Inspect, { session }), "configure")!.read(ctx)) as {
				entries: { kind: string; model?: unknown }[];
			};
			assert.equal(entries.filter((entry) => entry.kind === "pi.reset").length, 1);
			assert.ok(JSON.stringify(entries).includes("This conversation’s context was reset"));
			assert.equal(
				entries.some((entry) => entry.kind === "pi.assistant"),
				false,
			);
		}, context);
		await client.root(
			async (ctx) => {
				const control = await ctx.get(ControlPlugins, {});
				const off = await control.switch({ plugins: ["henn1001.context-reset"], on: false }, ctx);
				assert.equal(off.kind, "delivered");
				const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
				assert.deepEqual(
					(await settings.commands({}, ctx)).map(({ label }) => label),
					["Compact context"],
				);
				const [saved] = await settings.list({}, ctx);
				assert.ok(saved);
				const definition = { ...saved.definition, name: "Keep the unavailable action" };
				assert.deepEqual(
					(await settings.save({ schedule: saved.schedule, definition }, ctx)).definition.actions,
					definition.actions,
				);
				await assert.rejects(settings.save({ definition, confirmed: true }, ctx), /command is unavailable/);
			},
			within("disable only Context Reset", context),
		);
	},
);

test("a browserless mixed workflow waits for reset and compaction effects", { timeout: 30000 }, async (t) => {
	const root = await resetSource(true);
	t.after(() => rm(root, { recursive: true, force: true }));
	const server = await testServer({ plugins: [root, TEST_MODEL_PROVIDER], idleMs: 30000 }, context);
	t.after(() => server.close(context));
	const who = await owner(server, context);
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	const provider = await testModelProvider(
		server,
		{ workspace: pi, by: who, script: ["First answer", "Scheduled summary", "Second answer"] },
		context,
	);
	const session = await server.host.root(
		async (ctx) =>
			sessionOf(
				(
					await makeWorkspace(
						await ctx.get(Things, {}),
						SessionWorkspace,
						{
							workspace: pi,
							name: "Mixed command workflow",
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
	const definition: WorkflowDefinition = {
		name: "Context maintenance",
		trigger: { kind: "delay", minutes: 1 },
		actions: [
			{ kind: "command", command: { id: "henn1001.context-reset.reset", version: 1 } },
			{ kind: "prompt", prompt: "First workflow prompt" },
			{
				kind: "command",
				command: { id: "henn1001.session-automation.compact", version: 1, argument: "Keep the first prompt" },
			},
			{ kind: "prompt", prompt: "Second workflow prompt" },
		],
	};
	await client.root(
		async (ctx) => {
			const inspect = withTicks(await ctx.get(Inspect, { session }), "configure")!;
			await inspect.compactSmall(ctx);
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			const { schedule } = await settings.save({ definition, confirmed: true }, ctx);
			const now = Date.now.bind(Date);
			t.mock.method(Date, "now", () => now() + 61_000);
			await settings.enable({ schedule, enabled: true }, ctx);
			for (;;) {
				const [row] = await settings.list({}, ctx);
				if (row?.outcome !== undefined) {
					assert.equal(row.outcome, "success", row.message);
					break;
				}
				await new Promise((resolve) => setTimeout(resolve, 100));
			}
			const requests = (await inspect.requests(ctx)) as { role: string; content: unknown }[][];
			assert.equal(requests.length, 2);
			const messages = (i: number) => JSON.stringify(requests[i]?.filter((message) => message.role !== "system"));
			assert.ok(messages(0).includes("This conversation’s context was reset"), "first prompt sees reset note");
			const { entries } = (await inspect.read(ctx)) as {
				entries: { kind: string; model: { content: unknown }[] }[];
			};
			const summary = entries.find((entry) => entry.kind === "pi.compaction")?.model[0]?.content;
			assert.ok(summary, "compaction wrote a summary");
			assert.ok(messages(1).includes(JSON.stringify(summary)), "second prompt sees the placed summary");
		},
		within("mixed workflow outcome", context),
	);
});
