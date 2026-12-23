import assert from "node:assert/strict";
import { symlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

// Set PI_ROAM_TEST_PACKAGE to the installed package directory to qualify that host version.
const host = process.env.PI_ROAM_TEST_PACKAGE;
const api = async (name) =>
	host
		? import(
				pathToFileURL(
					resolve(
						host,
						name === "sessions"
							? "dist/plugins/sessions/contract.js"
							: name === "server/sign-in"
								? "dist/plugins/sign-in/contract.server.js"
								: `dist/src/api/v1/${name}.js`,
					),
				).href
			)
		: import(`@earendil-works/pi-roam/v1${name === "index" ? "" : `/${name}`}`);
const root = fileURLToPath(new URL("../", import.meta.url));
const skip = !process.env.CHROMIUM_BIN ? "Set CHROMIUM_BIN to run isolated browser tests" : false;
const { BACKGROUND_CONTEXT: ctx, SIGN_IN_STORAGE } = await api("index");
const { SignIns } = await api("server/sign-in");
const { Things, makeWorkspace, ServerRuntime } = await api("server");
const { SessionWorkspace } = await api("sessions");
const { openPage, owner, DESKTOP, PHONE, TEST_MODEL_PROVIDER, testModelProvider, callAnswer, person } =
	await api("testing");

test("quote selection in isolated main and subagent drafts", { skip, timeout: 120000 }, async () => {
	const page = await openPage({ plugins: [root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, ctx);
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
					"Answer for quote gate.\n\nLiteral \\*asterisk\\* and \\[example\\].",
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
						name: "Quote gate",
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
		await b.click('[data-subagent-card-open="Reviewer"]');
		await b.wait(`document.querySelectorAll('[data-transcript-answer="final"]').length === 2`);
		await b.type('[aria-placeholder="Message Pi…"]', "main draft");
		await b.type('[aria-placeholder="Message Reviewer…"]', "reviewer draft");
		const select = async (pane, from, to) =>
			b.evaluate(
				`(() => { const n = document.querySelectorAll('[data-transcript]')[${pane}].querySelector('[data-transcript-markdown] p').firstChild; const r = document.createRange(); r.setStart(n, ${from}); r.setEnd(n, ${to}); const s = getSelection(); s.removeAllRanges(); s.addRange(r); })()`,
			);
		const drafts = () =>
			b.evaluate(`[...document.querySelectorAll('[contenteditable=true]')].map(e => e.textContent)`);
		await select(0, 0, 6);
		await b.wait(`!!document.querySelector('[data-quote-selection]')`);
		await b.click("[data-quote-selection]");
		assert.deepEqual(await drafts(), ["main draft\n> Answer\n\n", "reviewer draft"]);
		await select(1, 0, 6);
		await b.wait(`!!document.querySelector('[data-quote-selection]')`);
		// Transfer keyboard focus, then activate with the browser's real Enter key.
		await b.evaluate(`document.querySelector('[data-quote-selection]').focus()`);
		await b.enter();
		assert.deepEqual(await drafts(), ["main draft\n> Answer\n\n", "reviewer draft\n> Answer\n\n"]);
		await b.evaluate(
			`(() => { const e=document.querySelector('[data-transcript="1"] [data-transcript-markdown]'); const r=document.createRange(); r.selectNodeContents(e); const s=getSelection(); s.removeAllRanges(); s.addRange(r); })()`,
		);
		await new Promise((resolve) => setTimeout(resolve, 200));
		await b.wait(`!!document.querySelector('[data-quote-selection]')`);
		await b.click("[data-quote-selection]");
		const multiline = (await drafts())[0];
		assert.match(multiline, /> Answer for quote gate\\\./);
		assert.ok(multiline.includes("> Literal \\*asterisk\\* and"));
		// The invisible MathML annotation must not appear as a second copy of the formula.
		assert.ok(multiline.includes("and example\\."));
		assert.equal((multiline.match(/example/g) ?? []).length, 1);
		assert.ok(!multiline.includes("> example\n"));
		await b.evaluate(
			`(() => { const a = [...document.querySelectorAll('[data-transcript]')].map(e => e.querySelector('[data-transcript-markdown] p')); const r = document.createRange(); r.setStart(a[0].firstChild, 0); r.setEnd(a[1].firstChild, 3); const s = getSelection(); s.removeAllRanges(); s.addRange(r); })()`,
		);
		await b.wait(`!document.querySelector('[data-quote-selection]')`);
		await b.evaluate(`document.querySelector('[data-transcript="1"]').setAttribute('data-transcript', 'mismatch')`);
		await select(0, 0, 6);
		await new Promise((resolve) => setTimeout(resolve, 100));
		assert.equal(await b.evaluate(`!!document.querySelector('[data-quote-selection]')`), false);
		await b.evaluate(`document.querySelector('[data-transcript="mismatch"]').setAttribute('data-transcript', '1')`);
		await select(0, 0, 6);
		await b.wait(`!!document.querySelector('[data-quote-selection]')`);
		// Remove the answer's marker after the action appeared: activation must revalidate it.
		await b.evaluate(
			`document.querySelector('[data-transcript="1"] [data-transcript-answer]').removeAttribute('data-transcript-answer')`,
		);
		await b.click("[data-quote-selection]");
		assert.deepEqual(await drafts(), [multiline, "reviewer draft\n> Answer\n\n"]);
		await select(0, 0, 6);
		await new Promise((resolve) => setTimeout(resolve, 100));
		assert.equal(await b.evaluate(`!!document.querySelector('[data-quote-selection]')`), false);
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});

test("touch activation and placement in a narrow isolated view", { skip, timeout: 120000 }, async () => {
	const page = await openPage({ plugins: [root, TEST_MODEL_PROVIDER], as: owner, viewport: PHONE }, ctx);
	const b = page.browser;
	try {
		await b.call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
		const who = await owner(page.server, ctx);
		const pi = await page.server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const answer = Array.from({ length: 24 }, (_, i) => `Touch selection passage ${i + 1} for testing.`).join("\n\n");
		const provider = await testModelProvider(page.server, { workspace: pi, by: who, script: [answer] }, ctx);
		const { workspace } = await page.server.host.root(
			async (c) =>
				makeWorkspace(
					await c.get(Things, {}),
					SessionWorkspace,
					{
						workspace: pi,
						name: "Touch gate",
						input: { model: { provider, model: "faux-1", thinking: "off" }, location: null },
						by: { kind: "person", person: who.person },
					},
					c,
				),
			ctx,
		);
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[contenteditable="true"]')`);
		await b.type('[contenteditable="true"]', "Question");
		await b.click("[data-composer-send]");
		await b.wait(`!!document.querySelector('[data-transcript-answer="final"] [data-transcript-markdown]')`);
		// Headless Chromium does not create a native selection on long-press; seed the range
		// to test the touch activation and placement separately.
		const scrollTop = await b.evaluate(`(() => {
      const paragraph = document.querySelectorAll('[data-transcript-markdown] p')[12];
      paragraph.scrollIntoView({ block: 'center', behavior: 'instant' });
      const range = document.createRange();
      range.setStart(paragraph.firstChild, 0);
      range.setEnd(paragraph.firstChild, 5);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
      return paragraph.closest('[data-transcript-scroller]').scrollTop;
    })()`);
		await b.wait(`!!document.querySelector('[data-quote-selection]')`);
		assert.equal(
			await b.evaluate(
				`!!document.querySelector('[data-quote-selection][data-hierarchy="primary"][data-icon-start] svg')`,
			),
			true,
		);
		// The action floats over transcript text, so its theme fill must be opaque.
		const alpha = await b.evaluate(`(() => {
      const button = document.querySelector('[data-quote-selection]');
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.fillStyle = getComputedStyle(button).backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
      return ctx.getImageData(0, 0, 1, 1).data[3];
    })()`);
		assert.equal(alpha, 255);
		const button = await b.box("[data-quote-selection]");
		const scroller = await b.box("[data-transcript-scroller]");
		assert.ok(
			button.x >= scroller.x &&
				button.y >= scroller.y &&
				button.x + button.width <= scroller.x + scroller.width &&
				button.y + button.height <= scroller.y + scroller.height,
		);
		const selectionTop = await b.evaluate("getSelection().getRangeAt(0).getBoundingClientRect().top");
		assert.ok(button.y + button.height <= selectionTop, "prefer placement above the selection");
		await b.evaluate(`document.querySelector('[data-transcript-scroller]').scrollTop = 0`);
		await b.wait(`!document.querySelector('[data-quote-selection]') && getSelection().toString() === 'Touch'`);
		await b.evaluate(`document.querySelector('[data-transcript-scroller]').scrollTop = ${scrollTop}`);
		await b.wait(`!!document.querySelector('[data-quote-selection]')`);
		const restored = await b.box("[data-quote-selection]");
		await b.call("Input.dispatchTouchEvent", {
			type: "touchStart",
			touchPoints: [{ x: restored.x + restored.width / 2, y: restored.y + restored.height / 2 }],
		});
		await b.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
		await b.wait(`document.querySelector('[contenteditable=true]').textContent.includes('> ')`);
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});

test.todo("select a passage with native long-press on a touch device");

test("plugin switches off and on independently", { skip, timeout: 120000 }, async () => {
	const page = await openPage({ plugins: [TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, ctx);
	const b = page.browser;
	try {
		await symlink(root, join(page.server.userRoot, "quote-reply"));
		await new Promise((resolve) => setTimeout(resolve, 1500));
		const applied = await page.server.apply(ctx);
		assert.ok(applied.steps.every((step) => step.hosts.every((host) => !host.report?.failed?.length)));
		const runtime = (await page.server.host.registry(ServerRuntime, ctx)).value;
		const change = async (on) =>
			runtime.plugins.change({ kind: "switch", request: { plugins: ["henn1001.quote-reply"], on } }, ctx);
		assert.equal((await change(false)).kind, "delivered");
		const who = await owner(page.server, ctx);
		const pi = await page.server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const provider = await testModelProvider(
			page.server,
			{ workspace: pi, by: who, script: ["Switchable answer."] },
			ctx,
		);
		const { workspace } = await page.server.host.root(
			async (c) =>
				makeWorkspace(
					await c.get(Things, {}),
					SessionWorkspace,
					{
						workspace: pi,
						name: "Switch gate",
						input: { model: { provider, model: "faux-1", thinking: "off" }, location: null },
						by: { kind: "person", person: who.person },
					},
					c,
				),
			ctx,
		);
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[contenteditable=true]')`);
		await b.type("[contenteditable=true]", "Question");
		await b.click("[data-composer-send]");
		await b.wait(`!!document.querySelector('[data-transcript-answer="final"] [data-transcript-markdown]')`);
		const select = () =>
			b.evaluate(
				`(() => { const n=document.querySelector('[data-transcript-markdown] p').firstChild; const r=document.createRange(); r.setStart(n,0); r.setEnd(n,6); const s=getSelection(); s.removeAllRanges(); s.addRange(r); })()`,
			);
		await select();
		await new Promise((resolve) => setTimeout(resolve, 200));
		assert.equal(await b.evaluate(`!!document.querySelector('[data-quote-selection]')`), false);
		await b.wait(
			`!!document.querySelector('[aria-label="Copy answer"]') && !!document.querySelector('[data-transcript-quote]')`,
		);
		await b.call("Browser.grantPermissions", {
			origin: page.origin,
			browserContextId: b.context,
			permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"],
		});
		await b.click('[aria-label="Copy answer"]');
		assert.equal(await b.evaluate(`navigator.clipboard.readText()`), "Switchable answer.");
		await b.click("[data-transcript-quote]");
		assert.match(
			await b.evaluate(`document.querySelector('[contenteditable=true]').textContent`),
			/> Switchable answer\./,
		);
		assert.equal((await change(true)).kind, "delivered");
		await b.reload();
		await b.wait(`!!document.querySelector('[data-transcript-answer="final"] [data-transcript-markdown]')`);
		await select();
		await b.wait(`!!document.querySelector('[data-quote-selection]')`);
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});

test("send two quotes, whole-answer actions, and read-only view", { skip, timeout: 120000 }, async () => {
	const page = await openPage({ plugins: [root, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, ctx);
	const b = page.browser;
	try {
		const who = await owner(page.server, ctx);
		const pi = await page.server.host.root(async (c) => (await c.get(Things, {})).pi({}, c), ctx);
		const provider = await testModelProvider(
			page.server,
			{ workspace: pi, by: who, script: ["Alpha segment and Beta segment."] },
			ctx,
		);
		const { workspace } = await page.server.host.root(
			async (c) =>
				makeWorkspace(
					await c.get(Things, {}),
					SessionWorkspace,
					{
						workspace: pi,
						name: "Send gate",
						input: { model: { provider, model: "faux-1", thinking: "off" }, location: null },
						by: { kind: "person", person: who.person },
					},
					c,
				),
			ctx,
		);
		await page.open(`/at/w/${workspace}`);
		await b.wait(`!!document.querySelector('[contenteditable=true]')`);
		await b.type("[contenteditable=true]", "Initial question");
		await b.click("[data-composer-send]");
		await b.wait(`!!document.querySelector('[data-transcript-answer="final"] [data-transcript-markdown]')`);
		const select = (start, end) =>
			b.evaluate(
				`(() => {const root=document.querySelector('[data-transcript-markdown] p');const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let n,offset=0,a,b;while(n=w.nextNode()){const next=offset+n.length;if(a===undefined&&${start}<next)a=[n,${start}-offset];if(${end}<=next){b=[n,${end}-offset];break}offset=next}const r=document.createRange();r.setStart(...a);r.setEnd(...b);const s=getSelection();s.removeAllRanges();s.addRange(r)})()`,
			);
		await select(0, 5);
		await b.wait(`!!document.querySelector('[data-quote-selection]')`);
		await b.click("[data-quote-selection]");
		await b.call("Input.insertText", { text: "My reply" });
		await select(18, 22);
		await b.wait(`!!document.querySelector('[data-quote-selection]')`);
		await b.click("[data-quote-selection]");
		assert.equal(
			await b.evaluate(`document.querySelector('[contenteditable=true]').textContent`),
			"> Alpha\n\nMy reply\n> Beta\n\n",
		);
		await b.click("[data-composer-send]");
		await b.wait(`document.querySelectorAll('[data-transcript-user="own"]').length >= 2`);
		const sent = await b.evaluate(
			`Array.from(document.querySelectorAll('[data-transcript-user="own"]')).at(-1).innerText`,
		);
		assert.match(sent, /Alpha[\s\S]*My reply[\s\S]*Beta/);
		assert.deepEqual(
			await b.evaluate(
				`Array.from(document.querySelectorAll('[data-transcript-user="own"]')).at(-1).querySelectorAll('[data-transcript-quoted]').length`,
			),
			2,
		);
		await b.wait(
			`!!document.querySelector('[aria-label="Copy answer"]') && !!document.querySelector('[data-transcript-quote]')`,
		);
		await b.call("Browser.grantPermissions", {
			origin: page.origin,
			browserContextId: b.context,
			permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"],
		});
		await b.click('[aria-label="Copy answer"]');
		assert.equal(await b.evaluate(`navigator.clipboard.readText()`), "Alpha segment and Beta segment.");
		await b.click("[data-transcript-quote]");
		assert.match(
			await b.evaluate(`document.querySelector('[contenteditable=true]').textContent`),
			/> Alpha segment and Beta segment\./,
		);
		const viewer = await person(page.server, { name: "Read only", in: [workspace], role: "viewer" }, ctx);
		const issued = await page.server.host.root(
			async (c) =>
				(await c.get(SignIns, {})).issue(
					{
						person: viewer.person,
						name: viewer.name,
						provider: "test",
						subject: viewer.person,
						label: "read-only test",
						kind: "browser",
					},
					c,
				),
			ctx,
		);
		await b.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(issued.token)})`);
		await b.reload();
		await b.wait(`!!document.querySelector('[data-transcript-answer="final"] [data-transcript-markdown]')`);
		await select(0, 5);
		await new Promise((resolve) => setTimeout(resolve, 200));
		assert.equal(await b.evaluate(`!!document.querySelector('[data-quote-selection]')`), false);
		assert.equal(await b.evaluate(`!!document.querySelector('[contenteditable=true]')`), false);
		assert.deepEqual(b.errors, []);
	} finally {
		await page.close(ctx);
	}
});
