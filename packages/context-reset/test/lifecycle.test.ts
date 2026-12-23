import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { test } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { ControlPlugins } from "@earendil-works/pi-roam/v1/control";
import { owner, testServer, within } from "@earendil-works/pi-roam/v1/testing";

// A non-required plugin root permits switches; the test server's home and data remain temporary.
import { resetSource } from "./source.ts";

const NAME = "henn1001.context-reset";

test("discovers Context reset and switches it off and on", { timeout: 120000 }, async (t) => {
	const root = await resetSource();
	t.after(() => rm(root, { recursive: true, force: true }));
	const server = await testServer({ sharedRoot: root }, context);
	try {
		const client = await server.client(await owner(server, context), context);
		await client.root(
			async (ctx) => {
				const control = await ctx.get(ControlPlugins, {});
				const rows = await until(control.plugins, () => true, ctx);
				const row = rows!.rows.find((item) => item.manifest?.name === NAME);
				assert.equal(row?.plugin, "packages/context-reset");
				assert.equal(row?.root, root);
				assert.equal(row?.manifest?.title, "Context reset");
				assert.equal(row?.state.kind, "loaded");
				const off = await control.switch({ plugins: [NAME], on: false }, ctx);
				assert.equal(off.kind, "delivered");
				if (off.kind !== "delivered") throw new Error("switch off was not delivered");
				assert.deepEqual(off.states, [{ plugin: NAME, state: "off" }]);
				const on = await control.switch({ plugins: [NAME], on: true }, ctx);
				assert.equal(on.kind, "delivered");
				if (on.kind !== "delivered") throw new Error("switch on was not delivered");
				assert.deepEqual(on.states, [{ plugin: NAME, state: "loaded" }]);
			},
			within("switch context reset", context),
		);
		assert.deepEqual(server.errors, []);
	} finally {
		await server.close(context);
	}
});
