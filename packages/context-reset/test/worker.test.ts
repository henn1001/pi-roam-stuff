import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
	BACKGROUND_CONTEXT as context,
	PI_WORKSPACE,
	sessionOf,
	Workspace,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { owner, person, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { ROOT_CONVERSATION_ID } from "@earendil-works/pi-roam/v1/worker";
import { Inspect } from "../../../test-fixtures/context-reset-inspect/own.ts";
import { ContextReset } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const INSPECT = fileURLToPath(new URL("../../../test-fixtures/context-reset-inspect/", import.meta.url));
const key = conversationKey(ROOT_CONVERSATION_ID);

test("reset is authorized and scoped to the session and key", { timeout: 120000 }, async () => {
	const server = await testServer({ plugins: [ROOT, INSPECT], idleMs: 30000 }, context);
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
