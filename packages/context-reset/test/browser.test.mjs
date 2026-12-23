import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as ctx, sessionOf, until, withTicks } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentConversation, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	DESKTOP,
	openPage,
	owner,
	PHONE,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { Inspect } from "../../../test-fixtures/context-reset-inspect/own.ts";
import { ContextReset } from "../own.ts";
import { ResetSettings } from "../settings.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const inspect = fileURLToPath(new URL("../../../test-fixtures/context-reset-inspect/", import.meta.url));
const skip = !process.env.CHROMIUM_BIN ? "Set CHROMIUM_BIN to run isolated browser tests" : false;

for (const [label, viewport] of [
	["desktop", DESKTOP],
	["phone", PHONE],
])
	test(`${label}: main command does not target main from a subagent pane`, { skip, timeout: 60000 }, async () => {
		const page = await openPage({ plugins: [root, inspect, TEST_MODEL_PROVIDER], as: owner, viewport }, ctx);
		const b = page.browser;
		try {
			const who = await owner(page.server, ctx);
			const pi = await page.server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
			const provider = await testModelProvider(
				page.server,
				{
					workspace: pi,
					by: who,
					script: [
						callAnswer("codemode", {
							code: 'return await tools.pi__subagents__tools__spawn({name:"Reviewer",task:"Respond.",wait:true});',
						}),
						"Main answer.",
					],
				},
				ctx,
			);
			const { workspace } = await page.server.host.root(
				async (c) =>
					makeWorkspace(
						await c.get(Things, {}),
						SessionWorkspace,
						{
							workspace: pi,
							name: "Reset gate",
							input: { model: { provider, model: "faux-1", thinking: "off" }, location: null },
							by: { kind: "person", person: who.person },
						},
						c,
					),
				ctx,
			);
			await page.open(`/at/w/${workspace}`);
			await b.wait(`!!document.querySelector('[contenteditable="true"]')`);
			await b.type('[contenteditable="true"]', "Create a reviewer.");
			await b.click("[data-composer-send]");
			await b.wait(
				`!!document.querySelector('[data-subagent-card-open="Reviewer"]') && !!document.querySelector('[data-transcript-answer="final"]')`,
			);
			await b.type('[aria-placeholder="Message Pi…"]', "main draft");
			await b.click('[data-subagent-card-open="Reviewer"]');
			await b.wait(`document.querySelectorAll('[data-transcript-answer="final"]').length === 2`);
			await b.type('[aria-placeholder="Message Reviewer…"]', "reviewer draft");
			const reviewer = await b.evaluate(
				`document.querySelector('[data-subagents-pane]').getAttribute('data-subagents-pane')`,
			);
			const client = await page.server.client(who, ctx);
			const state = () =>
				client.root(async (c) => {
					const inspector = withTicks(await c.get(Inspect, { session: sessionOf(workspace) }), "configure");
					return {
						main: await inspector.read(c),
						reviewer: await inspector.conversation({ conversation: reviewer }, c),
					};
				}, ctx);
			const before = await state();
			const menu = async (selector, query = "Reset context") => {
				await b.click(selector);
				await b.call("Input.dispatchKeyEvent", {
					type: "keyDown",
					key: "k",
					code: "KeyK",
					windowsVirtualKeyCode: 75,
					modifiers: 2,
				});
				await b.call("Input.dispatchKeyEvent", {
					type: "keyUp",
					key: "k",
					code: "KeyK",
					windowsVirtualKeyCode: 75,
					modifiers: 2,
				});
				await b.wait(`!!document.querySelector('[data-command-menu]')`);
				await b.type("[data-command-menu] input", query);
			};
			await menu('[aria-placeholder="Message Reviewer…"]');
			await new Promise((resolve) => setTimeout(resolve, 300));
			assert.equal(await b.evaluate(`!!document.querySelector('[data-command-row="Reset context"]')`), false);
			assert.deepEqual(await state(), before);
			await b.escape();
			if (label === "phone")
				await b.evaluate(
					`Array.from(document.querySelectorAll('[role=tab]')).find(e => e.textContent.trim() === 'Chat').click()`,
				);
			await menu('[aria-placeholder="Message Pi…"]');
			await b.wait(`!!document.querySelector('[data-command-row="Reset context"]')`);
			assert.equal(
				await b.evaluate(`!!document.querySelector('[data-command-more="henn1001.context-reset.reset-context"]')`),
				true,
			);
			await b.click('[data-command-row="Reset context"]');
			await b.wait(`!!document.querySelector('[data-things-confirm]')`);
			await b.click("[data-things-confirm-cancel]");
			assert.deepEqual(await state(), before);
			assert.equal(
				await b.evaluate(`document.querySelector('[aria-placeholder="Message Pi…"]').textContent`),
				"main draft",
			);
			await menu('[aria-placeholder="Message Pi…"]');
			await b.wait(`!!document.querySelector('[data-command-row="Reset context"]')`);
			await b.click('[data-command-row="Reset context"]');
			await b.wait(`!!document.querySelector('[data-things-confirm-go]')`);
			await b.click("[data-things-confirm-go]");
			await b.wait(
				`[...document.querySelectorAll('output')].some(e => e.textContent.includes('Context reset. Earlier messages remain available.'))`,
			);
			const after = await state();
			assert.equal(
				after.main.entries.filter((e) => e.kind === "pi.reset").length,
				before.main.entries.filter((e) => e.kind === "pi.reset").length + 1,
			);
			assert.deepEqual(after.reviewer, before.reviewer);
			assert.equal(
				await b.evaluate(`document.querySelector('[aria-placeholder="Message Pi…"]').textContent`),
				"main draft",
			);
			if (label === "phone")
				await b.evaluate(
					`Array.from(document.querySelectorAll('[role=tab]')).find(e => e.textContent.trim() === 'Reviewer').click()`,
				);
			assert.equal(
				await b.evaluate(`document.querySelector('[aria-placeholder="Message Reviewer…"]').textContent`),
				"reviewer draft",
			);
			await menu(
				label === "desktop" ? '[aria-placeholder="Message Pi…"]' : '[aria-placeholder="Message Reviewer…"]',
				"Browse files",
			);
			await b.wait(`!!document.querySelector('[data-command-row="Browse files"]')`);
			await b.click('[data-command-row="Browse files"]');
			await b.wait(`!!document.querySelector('[data-coding-view^="side:pi.files.pane"]')`);
			if (label === "desktop")
				await b.evaluate(
					`document.querySelector('[data-coding-view^="side:pi.files.pane"]').closest('[data-pane-body]').focus()`,
				);
			else await b.click('[data-coding-view^="side:pi.files.pane"]');
			await b.call("Input.dispatchKeyEvent", {
				type: "keyDown",
				key: "k",
				code: "KeyK",
				windowsVirtualKeyCode: 75,
				modifiers: 2,
			});
			await b.call("Input.dispatchKeyEvent", {
				type: "keyUp",
				key: "k",
				code: "KeyK",
				windowsVirtualKeyCode: 75,
				modifiers: 2,
			});
			await b.wait(`!!document.querySelector('[data-command-menu]')`);
			await b.type("[data-command-menu] input", "Reset context");
			await new Promise((resolve) => setTimeout(resolve, 300));
			assert.equal(await b.evaluate(`!!document.querySelector('[data-command-row="Reset context"]')`), false);
			assert.deepEqual(b.errors, []);
		} finally {
			await page.close(ctx);
		}
	});

test("busy feed removes the main command", { skip, timeout: 60000 }, async () => {
	const page = await openPage({ plugins: [root, inspect, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, ctx);
	const b = page.browser;
	try {
		const who = await owner(page.server, ctx);
		const pi = await page.server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const provider = await testModelProvider(
			page.server,
			{ workspace: pi, by: who, script: [callAnswer("reset_test_wait", {}), "Done."] },
			ctx,
		);
		const { workspace } = await page.server.host.root(
			async (c) =>
				makeWorkspace(
					await c.get(Things, {}),
					SessionWorkspace,
					{
						workspace: pi,
						name: "Busy reset",
						input: { model: { provider, model: "faux-1", thinking: "off" }, location: null },
						by: { kind: "person", person: who.person },
					},
					c,
				),
			ctx,
		);
		const clients = await Promise.all([page.server.client(who, ctx), page.server.client(who, ctx)]);
		const session = sessionOf(workspace);
		const inspectState = () =>
			clients[0].root(async (c) => {
				const inspector = withTicks(await c.get(Inspect, { session }), "configure");
				return inspector.read(c);
			}, ctx);
		const reset = (client) =>
			client.root(async (c) => {
				const remote = withTicks(await c.get(ContextReset, { session }), "configure");
				return remote.reset({ conversation: "1" }, c);
			}, ctx);
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[contenteditable=true]')`);
		assert.equal(await reset(clients[0]), "placed");
		await b.type("[contenteditable=true]", "Start the wait");
		await b.click("[data-composer-send]");
		await b.wait(`!!document.querySelector('[data-composer-stop]')`);
		await b.click("[contenteditable=true]");
		await b.call("Input.dispatchKeyEvent", {
			type: "keyDown",
			key: "k",
			code: "KeyK",
			windowsVirtualKeyCode: 75,
			modifiers: 2,
		});
		await b.call("Input.dispatchKeyEvent", {
			type: "keyUp",
			key: "k",
			code: "KeyK",
			windowsVirtualKeyCode: 75,
			modifiers: 2,
		});
		await b.wait(`!!document.querySelector('[data-command-menu]')`);
		await b.type("[data-command-menu] input", "Reset context");
		await new Promise((resolve) => setTimeout(resolve, 300));
		assert.equal(await b.evaluate(`!!document.querySelector('[data-command-row="Reset context"]')`), false);
		const before = await inspectState();
		await clients[0].root(async (c) => {
			const feed = withTicks(await c.get(AgentConversation, { session, conversation: "1" }), "send");
			await feed.submit({ parts: ["Queued followup"], whenBusy: "followUp", requestId: "queued-followup" }, c);
		}, ctx);
		assert.deepEqual(await Promise.all(clients.map(reset)), ["pending", "pending"]);
		const queued = await inspectState();
		assert.equal(
			queued.entries.filter((e) => e.kind === "pi.reset").length,
			before.entries.filter((e) => e.kind === "pi.reset").length,
		);
		const receipts = queued.submissions.filter((s) => s.type === "write" && s.status === "queued");
		assert.equal(receipts.length, 2);
		assert.notEqual(receipts[0].id, receipts[1].id);
		assert.equal(
			await b.evaluate(
				`[...document.querySelectorAll('output')].some(e => e.textContent.includes('Context reset. Earlier messages remain available.'))`,
			),
			false,
		);
		await b.escape();
		let after;
		for (let i = 0; i < 150; i++) {
			after = await inspectState();
			if (
				after.entries.some(
					(entry) => entry.kind === "pi.harness.input" && JSON.stringify(entry.model).includes("Queued followup"),
				)
			)
				break;
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		const followup = after.entries.find(
			(entry) => entry.kind === "pi.harness.input" && JSON.stringify(entry.model).includes("Queued followup"),
		);
		assert.ok(followup, "queued input started after the first run");
		const resetEntries = after.entries.filter((entry) => entry.kind === "pi.reset");
		assert.equal(resetEntries.length, before.entries.filter((entry) => entry.kind === "pi.reset").length + 2);
		assert.ok(resetEntries.every((entry) => entry.id < followup.id));
		for (let i = 0; i < 200; i++) {
			after = await inspectState();
			if (
				after.entries.some(
					(entry) =>
						entry.kind === "pi.assistant" &&
						entry.id > followup.id &&
						JSON.stringify(entry.model).includes("Done."),
				)
			)
				break;
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		assert.ok(
			after.entries.some(
				(entry) =>
					entry.kind === "pi.assistant" && entry.id > followup.id && JSON.stringify(entry.model).includes("Done."),
			),
			"queued input ran to completion",
		);
		const settled = await clients[0].root(async (c) => {
			const inspector = withTicks(await c.get(Inspect, { session }), "configure");
			return inspector.receipts({ ids: receipts.map((receipt) => receipt.id) }, c);
		}, ctx);
		assert.deepEqual(
			settled.map((receipt) => receipt.status),
			["done", "done"],
		);
		assert.notEqual(settled[0].entry, settled[1].entry);
		assert.ok(
			settled.every((receipt) =>
				after.entries.some((entry) => entry.id === receipt.entry && entry.kind === "pi.reset"),
			),
		);
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});

test("a reset racing a send reports pending without retry", { skip, timeout: 60000 }, async () => {
	const page = await openPage({ plugins: [root, inspect, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, ctx);
	const b = page.browser;
	let hold;
	try {
		const who = await owner(page.server, ctx);
		const pi = await page.server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const provider = await testModelProvider(
			page.server,
			{ workspace: pi, by: who, script: [callAnswer("reset_test_wait", {}), "Done."] },
			ctx,
		);
		const { workspace } = await page.server.host.root(
			async (c) =>
				makeWorkspace(
					await c.get(Things, {}),
					SessionWorkspace,
					{
						workspace: pi,
						name: "Reset race",
						input: { model: { provider, model: "faux-1", thinking: "off" }, location: null },
						by: { kind: "person", person: who.person },
					},
					c,
				),
			ctx,
		);
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[contenteditable=true]')`);
		await b.click("[contenteditable=true]");
		await b.call("Input.dispatchKeyEvent", {
			type: "keyDown",
			key: "k",
			code: "KeyK",
			windowsVirtualKeyCode: 75,
			modifiers: 2,
		});
		await b.call("Input.dispatchKeyEvent", {
			type: "keyUp",
			key: "k",
			code: "KeyK",
			windowsVirtualKeyCode: 75,
			modifiers: 2,
		});
		await b.wait(`!!document.querySelector('[data-command-menu]')`);
		await b.type("[data-command-menu] input", "Reset context");
		await b.wait(`!!document.querySelector('[data-command-row="Reset context"]')`);
		const client = await page.server.client(who, ctx);
		const session = sessionOf(workspace);
		const inspectCall = (fn) =>
			client.root(async (c) => fn(withTicks(await c.get(Inspect, { session }), "configure"), c), ctx);
		hold = inspectCall((remote, c) => remote.hold(c));
		for (let i = 0; i < 100 && !(await inspectCall((remote, c) => remote.holding(c))); i++)
			await new Promise((resolve) => setTimeout(resolve, 20));
		assert.equal(await inspectCall((remote, c) => remote.holding(c)), true);
		await b.click('[data-command-row="Reset context"]');
		await b.wait(`!!document.querySelector('[data-things-confirm-go]')`);
		await b.click("[data-things-confirm-go]");
		await hold;
		await b.wait(
			`[...document.querySelectorAll('output')].some(e => e.textContent.includes('Reset accepted. It may still be pending.'))`,
		);
		assert.equal(
			await b.evaluate(
				`[...document.querySelectorAll('output')].some(e => e.textContent.includes('Context reset. Earlier messages remain available.'))`,
			),
			false,
		);
		await b.wait(`!document.querySelector('[data-composer-stop]')`);
		const after = await inspectCall((remote, c) => remote.read(c));
		assert.equal(after.entries.filter((e) => e.kind === "pi.reset").length, 1);
		assert.deepEqual(b.errors, []);
	} finally {
		await hold;
		await page.close(ctx);
	}
});

test("reset preserves history but cuts the next model context", { skip, timeout: 90000 }, async () => {
	const page = await openPage({ plugins: [root, inspect, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, ctx);
	const b = page.browser;
	try {
		const who = await owner(page.server, ctx);
		const pi = await page.server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const code =
			'const search = await tools.pi__context__tools__search({query:"marblequartz"}); const read = await tools.pi__context__tools__read({mode:"tail",count:10}); return {search,read};';
		const provider = await testModelProvider(
			page.server,
			{ workspace: pi, by: who, script: [callAnswer("codemode", { code }), "Done."] },
			ctx,
		);
		const { workspace } = await page.server.host.root(
			async (c) =>
				makeWorkspace(
					await c.get(Things, {}),
					SessionWorkspace,
					{
						workspace: pi,
						name: "History reset",
						input: { model: { provider, model: "faux-1", thinking: "off" }, location: null },
						by: { kind: "person", person: who.person },
					},
					c,
				),
			ctx,
		);
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[contenteditable=true]')`);
		await b.type("[contenteditable=true]", "Secret marblequartz before reset");
		await b.click("[data-composer-send]");
		await b.wait(`!!document.querySelector('[data-composer-stop]')`);
		await b.wait(`!document.querySelector('[data-composer-stop]')`);
		const client = await page.server.client(who, ctx);
		const session = sessionOf(workspace);
		const inspectCall = (fn) =>
			client.root(async (c) => fn(withTicks(await c.get(Inspect, { session }), "configure"), c), ctx);
		const before = await inspectCall((remote, c) => remote.requests(c));
		const transcript = await inspectCall((remote, c) => remote.read(c));
		assert.ok(JSON.stringify(transcript.entries).includes("Secret marblequartz before reset"));
		const seed = await page.server.host.root(async (c) => {
			const one = await c.get(OneThing, { kind: ResetSettings.name });
			return until(one.thing, (thing) => thing !== "", c);
		}, ctx);
		await client.root(async (c) => {
			const setting = withTicks(await c.get(ResetSettings.contract, { workspace: pi, thing: seed }), "edit");
			await setting.set({ note: "Custom model context note" }, c);
		}, ctx);
		for (let i = 0; i < 100; i++) {
			if ((await inspectCall((remote, c) => remote.effective(c)))?.note === "Custom model context note") break;
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		assert.equal((await inspectCall((remote, c) => remote.effective(c)))?.note, "Custom model context note");
		await new Promise((resolve) => setTimeout(resolve, 1200));
		const placement = await client.root(
			async (c) => withTicks(await c.get(ContextReset, { session }), "configure").reset({ conversation: "1" }, c),
			ctx,
		);
		assert.equal(placement, "placed");
		await new Promise((resolve) => setTimeout(resolve, 500));
		assert.equal((await inspectCall((remote, c) => remote.requests(c))).length, before.length);
		await b.type("[contenteditable=true]", "Question after reset");
		await b.click("[data-composer-send]");
		await b.wait(`!!document.querySelector('[data-composer-stop]')`);
		await b.wait(`!document.querySelector('[data-composer-stop]')`);
		const requests = await inspectCall((remote, c) => remote.requests(c));
		const first = requests[before.length];
		const users = first.filter((message) => message.role === "user");
		assert.equal(users[0].content, "Custom model context note");
		assert.ok(JSON.stringify(users[1]).includes("Question after reset"));
		assert.ok(!JSON.stringify(first).includes("Secret marblequartz before reset"));
		let result;
		for (let i = 0; i < 100 && !result; i++) {
			const after = await inspectCall((remote, c) => remote.read(c));
			const marker = after.entries.find((entry) => entry.kind === "pi.reset");
			assert.ok(
				after.entries.some(
					(entry) =>
						entry.kind === "pi.harness.input" &&
						JSON.stringify(entry.model).includes("Secret marblequartz before reset"),
				),
			);
			result = after.entries.find((entry) => entry.kind === "pi.tool-result" && entry.id > marker.id);
			if (!result) await new Promise((resolve) => setTimeout(resolve, 100));
		}
		assert.ok(result, "post-reset history tool call completed");
		const toolResult = result.model[0];
		assert.equal(toolResult.isError, false);
		const history = JSON.parse(toolResult.content[1].text);
		assert.ok(history.search.hits.some((hit) => hit.snippet.includes("Secret marblequartz before reset")));
		assert.ok(history.read.entries.some((entry) => entry.text.includes("Secret marblequartz before reset")));
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});

test("an idle reset can start a kept queued input", { skip, timeout: 90000 }, async () => {
	const page = await openPage({ plugins: [root, inspect, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, ctx);
	const b = page.browser;
	try {
		const who = await owner(page.server, ctx);
		const pi = await page.server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const provider = await testModelProvider(
			page.server,
			{ workspace: pi, by: who, script: [callAnswer("reset_test_wait", {}), "Done."] },
			ctx,
		);
		const { workspace } = await page.server.host.root(
			async (c) =>
				makeWorkspace(
					await c.get(Things, {}),
					SessionWorkspace,
					{
						workspace: pi,
						name: "Idle queued input",
						input: { model: { provider, model: "faux-1", thinking: "off" }, location: null },
						by: { kind: "person", person: who.person },
					},
					c,
				),
			ctx,
		);
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[contenteditable=true]')`);
		await b.type("[contenteditable=true]", "Start a run");
		await b.click("[data-composer-send]");
		await b.wait(`!!document.querySelector('[data-composer-stop]')`);
		const client = await page.server.client(who, ctx);
		const session = sessionOf(workspace);
		const inspectCall = (fn) =>
			client.root(async (c) => fn(withTicks(await c.get(Inspect, { session }), "configure"), c), ctx);
		await inspectCall((remote, c) => remote.keepAndAbort(c));
		const before = await inspectCall((remote, c) => remote.read(c));
		assert.equal(
			before.submissions.filter((submission) => submission.type === "input" && submission.status === "queued")
				.length,
			1,
		);
		const priorRequests = await inspectCall((remote, c) => remote.requests(c));
		const placement = await client.root(
			async (c) => withTicks(await c.get(ContextReset, { session }), "configure").reset({ conversation: "1" }, c),
			ctx,
		);
		assert.equal(placement, "placed");
		let after, requests;
		for (let i = 0; i < 200; i++) {
			after = await inspectCall((remote, c) => remote.read(c));
			requests = await inspectCall((remote, c) => remote.requests(c));
			const input = after.entries.find(
				(entry) => entry.kind === "pi.user" && JSON.stringify(entry.model).includes("Kept queued input"),
			);
			if (
				input &&
				after.entries.some(
					(entry) =>
						entry.kind === "pi.assistant" && entry.id > input.id && JSON.stringify(entry.model).includes("Done."),
				)
			)
				break;
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		const marker = after.entries.find((entry) => entry.kind === "pi.reset");
		const input = after.entries.find(
			(entry) => entry.kind === "pi.user" && JSON.stringify(entry.model).includes("Kept queued input"),
		);
		assert.ok(input && marker && marker.id < input.id);
		assert.ok(
			after.entries.some(
				(entry) =>
					entry.kind === "pi.assistant" && entry.id > input.id && JSON.stringify(entry.model).includes("Done."),
			),
		);
		assert.ok(requests.length > priorRequests.length, "reset started the kept input turn");
		const modelInput = requests[priorRequests.length].filter((message) => message.role === "user");
		assert.match(modelInput[0].content, /^This conversation’s context was reset/);
		assert.ok(JSON.stringify(modelInput[1]).includes("Kept queued input"));
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});

test("global Settings edits the note used by a reset", { skip, timeout: 60000 }, async () => {
	const page = await openPage({ plugins: [root, inspect], as: owner, viewport: DESKTOP }, ctx);
	const b = page.browser;
	try {
		const who = await owner(page.server, ctx);
		const pi = await page.server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const { workspace } = await page.server.host.root(
			async (c) =>
				makeWorkspace(
					await c.get(Things, {}),
					SessionWorkspace,
					{
						workspace: pi,
						name: "Settings test",
						input: {},
						by: { kind: "person", person: who.person },
					},
					c,
				),
			ctx,
		);
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[contenteditable=true]')`);
		await b.click("[data-coding-pi-settings]");
		await b.wait(`!!document.querySelector('[data-things-workspace-settings]')`);
		await b.evaluate(
			`Array.from(document.querySelectorAll('[data-things-row]')).find(e => e.textContent.trim() === 'Context reset').click()`,
		);
		await b.wait(`!!document.querySelector('[data-reset-settings-note]')`);
		await b.click("[data-reset-settings-note]");
		await b.wait(`!!document.querySelector('[data-reset-settings-editor]')`);
		await b.click("[data-reset-settings-editor]");
		await b.call("Input.dispatchKeyEvent", {
			type: "keyDown",
			key: "a",
			code: "KeyA",
			windowsVirtualKeyCode: 65,
			modifiers: 2,
		});
		await b.call("Input.dispatchKeyEvent", {
			type: "keyUp",
			key: "a",
			code: "KeyA",
			windowsVirtualKeyCode: 65,
			modifiers: 2,
		});
		await b.call("Input.insertText", { text: "A custom reset note" });
		await b.click("[data-reset-settings-save]");
		await b.wait(`document.querySelector('[data-reset-settings-note]')?.textContent.includes('A custom reset note')`);
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[contenteditable=true]')`);
		await b.click("[contenteditable=true]");
		await b.call("Input.dispatchKeyEvent", {
			type: "keyDown",
			key: "k",
			code: "KeyK",
			windowsVirtualKeyCode: 75,
			modifiers: 2,
		});
		await b.call("Input.dispatchKeyEvent", {
			type: "keyUp",
			key: "k",
			code: "KeyK",
			windowsVirtualKeyCode: 75,
			modifiers: 2,
		});
		await b.wait(`!!document.querySelector('[data-command-menu]')`);
		await b.type("[data-command-menu] input", "Reset context");
		await b.wait(`!!document.querySelector('[data-command-row="Reset context"]')`);
		await b.click('[data-command-row="Reset context"]');
		await b.wait(`!!document.querySelector('[data-things-confirm-go]')`);
		await b.click("[data-things-confirm-go]");
		await b.wait(
			`[...document.querySelectorAll('output')].some(e => e.textContent.includes('Context reset. Earlier messages remain available.'))`,
		);
		const client = await page.server.client(who, ctx);
		const state = await client.root(
			async (c) => withTicks(await c.get(Inspect, { session: sessionOf(workspace) }), "configure").read(c),
			ctx,
		);
		assert.equal(state.entries.find((entry) => entry.kind === "pi.reset").model[0].content, "A custom reset note");
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});

test("session Settings creates an inherited-note override", { skip, timeout: 60000 }, async () => {
	const page = await openPage({ plugins: [root, inspect], as: owner, viewport: DESKTOP }, ctx);
	const b = page.browser;
	try {
		const who = await owner(page.server, ctx);
		const pi = await page.server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const { workspace } = await page.server.host.root(
			async (c) =>
				makeWorkspace(
					await c.get(Things, {}),
					SessionWorkspace,
					{
						workspace: pi,
						name: "Settings test",
						input: {},
						by: { kind: "person", person: who.person },
					},
					c,
				),
			ctx,
		);
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[data-coding-more]')`);
		await b.click("[data-coding-more]");
		await b.click('[data-coding-action="pi.coding.settings"]');
		await b.wait(`!!document.querySelector('[data-things-workspace-settings]')`);
		await b.evaluate(
			`Array.from(document.querySelectorAll('[data-things-row]')).find(e => e.textContent.includes('Context reset')).click()`,
		);
		await b.wait(`!!document.querySelector('[data-things-override]')`);
		await b.click("[data-things-override]");
		await b.wait(`!!document.querySelector('[data-reset-settings-make]')`);
		assert.match(
			await b.evaluate(`document.querySelector('[data-reset-settings-make]').value`),
			/^This conversation’s context was reset/,
		);
		await b.click("[data-reset-settings-make]");
		await b.call("Input.dispatchKeyEvent", {
			type: "keyDown",
			key: "a",
			code: "KeyA",
			windowsVirtualKeyCode: 65,
			modifiers: 2,
		});
		await b.call("Input.dispatchKeyEvent", {
			type: "keyUp",
			key: "a",
			code: "KeyA",
			windowsVirtualKeyCode: 65,
			modifiers: 2,
		});
		await b.call("Input.insertText", { text: "Session override" });
		await b.click("[data-things-make-go]");
		await b.wait(`!document.querySelector('[data-reset-settings-make]')`);
		const client = await page.server.client(who, ctx);
		const inspectCall = (fn) =>
			client.root(
				async (c) => fn(withTicks(await c.get(Inspect, { session: sessionOf(workspace) }), "configure"), c),
				ctx,
			);
		let setting;
		for (let i = 0; i < 100; i++) {
			setting = await inspectCall((remote, c) => remote.effective(c));
			if (setting?.note === "Session override") break;
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		assert.equal(setting?.note, "Session override");
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[contenteditable=true]')`);
		await b.click("[contenteditable=true]");
		await b.call("Input.dispatchKeyEvent", {
			type: "keyDown",
			key: "k",
			code: "KeyK",
			windowsVirtualKeyCode: 75,
			modifiers: 2,
		});
		await b.call("Input.dispatchKeyEvent", {
			type: "keyUp",
			key: "k",
			code: "KeyK",
			windowsVirtualKeyCode: 75,
			modifiers: 2,
		});
		await b.wait(`!!document.querySelector('[data-command-menu]')`);
		await b.type("[data-command-menu] input", "Reset context");
		await b.wait(`!!document.querySelector('[data-command-row="Reset context"]')`);
		await b.click('[data-command-row="Reset context"]');
		await b.wait(`!!document.querySelector('[data-things-confirm-go]')`);
		await b.click("[data-things-confirm-go]");
		await b.wait(
			`[...document.querySelectorAll('output')].some(e => e.textContent.includes('Context reset. Earlier messages remain available.'))`,
		);
		const state = await inspectCall((remote, c) => remote.read(c));
		assert.equal(state.entries.find((entry) => entry.kind === "pi.reset").model[0].content, "Session override");
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});

test("project Settings creates an override inherited by its session", { skip, timeout: 60000 }, async () => {
	const page = await openPage({ plugins: [root, inspect], as: owner, viewport: DESKTOP }, ctx);
	const b = page.browser;
	try {
		const who = await owner(page.server, ctx);
		const pi = await page.server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const { workspace: project } = await page.server.host.root(
			async (c) =>
				makeWorkspace(
					await c.get(Things, {}),
					Project,
					{
						workspace: pi,
						name: "Reset project",
						input: { folder: page.server.home },
						by: { kind: "person", person: who.person },
					},
					c,
				),
			ctx,
		);
		const { workspace } = await page.server.host.root(
			async (c) =>
				makeWorkspace(
					await c.get(Things, {}),
					SessionWorkspace,
					{
						workspace: project,
						name: "Reset session",
						input: { location: null },
						by: { kind: "person", person: who.person },
					},
					c,
				),
			ctx,
		);
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[aria-label="Actions for Reset project"]')`);
		await b.click('[aria-label="Actions for Reset project"]');
		await b.click('[data-coding-action="pi.coding.settings"]');
		await b.wait(`!!document.querySelector('[data-things-workspace-settings]')`);
		await b.evaluate(
			`Array.from(document.querySelectorAll('[data-things-row]')).find(e => e.textContent.includes('Context reset')).click()`,
		);
		await b.wait(`!!document.querySelector('[data-things-override]')`);
		await b.click("[data-things-override]");
		await b.wait(`!!document.querySelector('[data-reset-settings-make]')`);
		assert.match(
			await b.evaluate(`document.querySelector('[data-reset-settings-make]').value`),
			/^This conversation’s context was reset/,
		);
		await b.click("[data-reset-settings-make]");
		await b.call("Input.dispatchKeyEvent", {
			type: "keyDown",
			key: "a",
			code: "KeyA",
			windowsVirtualKeyCode: 65,
			modifiers: 2,
		});
		await b.call("Input.dispatchKeyEvent", {
			type: "keyUp",
			key: "a",
			code: "KeyA",
			windowsVirtualKeyCode: 65,
			modifiers: 2,
		});
		await b.call("Input.insertText", { text: "Project override" });
		await b.click("[data-things-make-go]");
		await b.wait(`!document.querySelector('[data-reset-settings-make]')`);
		const client = await page.server.client(who, ctx);
		const inspectCall = (fn) =>
			client.root(
				async (c) => fn(withTicks(await c.get(Inspect, { session: sessionOf(workspace) }), "configure"), c),
				ctx,
			);
		let setting;
		for (let i = 0; i < 100; i++) {
			setting = await inspectCall((remote, c) => remote.effective(c));
			if (setting?.note === "Project override") break;
			await new Promise((resolve) => setTimeout(resolve, 100));
		}
		assert.equal(setting?.note, "Project override");
		const placement = await client.root(
			async (c) =>
				withTicks(await c.get(ContextReset, { session: sessionOf(workspace) }), "configure").reset(
					{ conversation: "1" },
					c,
				),
			ctx,
		);
		assert.equal(placement, "placed");
		const state = await inspectCall((remote, c) => remote.read(c));
		assert.equal(state.entries.find((entry) => entry.kind === "pi.reset").model[0].content, "Project override");
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});
