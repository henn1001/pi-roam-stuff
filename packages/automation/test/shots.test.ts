// The README's screenshots, from a real Pi Roam server with this plugin and a faux model: three sessions' agents make
// five schedules, then the Automations list, split editor, in-pane details on desktop and phone, and the session
// that received a scheduled prompt. A browser test: it runs only with
// `CHROMIUM_BIN` and `AUTOMATION_SHOTS` naming the folder the PNGs go to (`docs/`).

import assert from "node:assert/strict";
import { cp, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	idOf,
	type PiRoamPrincipal,
	type SessionId,
	sessionOf,
	ThingsList,
	until,
	uuidv7,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	AgentConversation,
	AgentKind,
	SessionDefaultsKind,
	SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import {
	type Browser,
	callAnswer,
	ids,
	owner as machineOwner,
	openPage,
	type PagePerson,
	PHONE,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	type Viewport,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { AutomationsPageKind, AutomationToolsKind } from "../contract.ts";
import { AutomationOverview, type ScheduleRow } from "../own.ts";
import { automationClock, nameAutomationTick } from "./fixtures/automation-clock.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const SHOTS = process.env.AUTOMATION_SHOTS;

/** Builds a server and a page: about 10 s alone, far more under load. */
const BROWSER = {
	timeout: 600_000,
	skip:
		process.env.CHROMIUM_BIN === undefined ? "no CHROMIUM_BIN" : SHOTS === undefined ? "no AUTOMATION_SHOTS" : false,
};

/** Wide enough to catch an accidental return to the centered, narrow table layout. */
const DESKTOP: Viewport = { width: 1600, height: 900, phone: false };

/** A code mode answer running `code`. */
function script(code: string): string {
	return callAnswer("codemode", { code });
}

const TOOLS = "tools.henn1001__automation__tools__";

/** The first session's agent: schedules the tweets every 13 hours, due a minute ago, then answers its run. */
const TWEETS_SCRIPT = [
	script(
		`return await ${TOOLS}schedule({ name: 'Tweets from @badlogicgames', every: '13h', ` +
			"prompt: 'Read the new posts of @badlogicgames on X since the last run and tell me what is new, in a few lines.', " +
			"first: new Date(Date.now() - 60000).toISOString() });",
	),
	"Done: Tweets from @badlogicgames runs every 13 hours, the first time right now.",
	[
		"2 new posts from @badlogicgames since the last run:",
		"",
		"1. A thread on running coding agents on a home server, with a screenshot of the session rail.",
		"2. A reply about turning agent tools on and off per project.",
		"",
		"Nothing that needs an answer from you.",
	].join("\n"),
];

/**
 * The second session's agent: the morning news every day at 7 tomorrow, a weekly audit it pauses, and a one-off
 * reminder in two hours.
 */
const NEWS_SCRIPT = [
	script(
		"const at = new Date(); at.setDate(at.getDate() + 1); at.setHours(7, 0, 0, 0);\n" +
			`await ${TOOLS}schedule({ name: 'Morning news', every: '1d', first: at.toISOString(), ` +
			"prompt: 'Summarize the morning news: tech, Austria, the world. Five bullet points at most.' });\n" +
			`const audit = await ${TOOLS}schedule({ name: 'Dependency audit', every: '7d', ` +
			"prompt: 'Run npm audit in the project and report new advisories.' });\n" +
			`await ${TOOLS}pause({ schedule: audit.schedule });\n` +
			`return await ${TOOLS}schedule({ name: 'Call the dentist', ` +
			"prompt: 'Remind me to call the dentist about moving the appointment on Thursday.', " +
			"first: new Date(Date.now() + 2 * 3600000 + 60000).toISOString() });",
	),
	"Scheduled Morning news daily at 7:00. Dependency audit is made but paused, as you asked. I'll remind you to call " +
		"the dentist in two hours.",
];

/** The third session's agent: a one-off follow-up on a review, due at once (the test's lead), then its answer. */
const reviewScript = (first: string) => [
	script(
		`return await ${TOOLS}schedule({ name: 'Review of PR #412', ` +
			"prompt: 'Check whether Armin reviewed PR #412 and tell me what he asked for.', " +
			`first: ${JSON.stringify(first)} });`,
	),
	"I'll check back on PR #412's review once, shortly.",
	"Armin approved PR #412 with two nits: a missing test for the empty list, and a typo in the changelog.",
];

it("leaves the README's screenshots", BROWSER, async (test) => {
	const plugin = await pluginCopy();
	await nameAutomationTick(plugin);
	const clock = automationClock(test.mock);
	const page = await openPage(
		{
			plugins: [plugin, TEST_MODEL_PROVIDER],
			as: (server, ctx) => machineOwner(server, ctx),
			viewport: DESKTOP,
		},
		context,
	);
	const b = page.browser;
	// The follow-up runs 1.5 s after it is made: the agents' least lead is a minute.
	process.env.AUTOMATION_ONCE_LEAD_MS = "500";
	try {
		const world = { t: page.server, owner: page.as, pi: await piOf(page.server) };
		await sessionsAnswer(world, TWEETS_SCRIPT);
		const tweets = await newSession(world, "Badlogic tweets");
		await say(world, tweets, "Check @badlogicgames' tweets every 13 hours and tell me what's new");
		await sessionsAnswer(world, NEWS_SCRIPT);
		const news = await newSession(world, "News desk");
		await say(world, news, "Give me the morning news every day at 7, and a weekly dependency audit, paused for now");
		await sessionsAnswer(world, reviewScript(new Date(clock.now + 1500).toISOString()));
		const review = await newSession(world, "PR #412");
		await say(world, review, "Check back on Armin's review of PR #412 in a bit");
		await overview(world, (rows) => rows.length === 5);
		await clock.nextTick();
		const rows = await overview(
			world,
			(rows) => rows.length === 5 && rows.filter((row) => row.runs === 1 && row.lastAt > 0).length === 2,
		);
		const openDetails = (name: string) => `[data-detail-row="${rows.find((row) => row.name === name)!.schedule}"]`;
		const heading = (name: string) =>
			`document.querySelector("#automations-heading")?.textContent === ${JSON.stringify(name)}`;

		await sharp(b, DESKTOP);
		await b.call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
		await page.open("/?app=pi.coding.app");
		await b.wait(`document.querySelector("[data-automation-nav]") !== null`);
		assert.equal(await b.evaluate(`document.querySelectorAll("[data-automation-row]").length`), 0);
		await b.click("[data-automation-nav]");
		await b.wait(`document.querySelectorAll("[data-automation-row]").length === 5`);
		assert.equal(
			await b.evaluate(
				`Array.from(document.querySelectorAll("[data-coding-sidebar] a")).filter(a => a.offsetWidth > 0 && a.textContent.trim() === "Automations").length`,
			),
			1,
		);
		assert.equal(
			await b.evaluate(`document.querySelectorAll("[data-coding-sidebar] [data-automation-row]").length`),
			0,
		);
		await b.wait(`document.querySelector("[data-automation-section]")?.textContent.includes("in 13h")`);
		await b.wait(`document.querySelector("[data-automation-section]")?.textContent.includes("in 2h")`);
		await b.wait(`document.querySelector("[data-automation-done]") !== null`);
		assert.ok((await b.box("[data-automation-row]")).width > 1050, "table uses the wide pane");
		await shot(b, "1-automations");
		await checkFilterDismissal(b);
		await press(b, "New automation");
		const dialog = "[data-automation-editor]";
		await b.wait(`document.querySelector('${dialog} select')?.options.length > 1`);
		await b.type(`${dialog} input[id$="-name"]`, "Release check");
		await select(b, `${dialog} select`, review);
		await b.type(`${dialog} textarea`, "Check the release checklist.");
		assert.deepEqual(
			await b.evaluate(`Array.from(document.querySelectorAll('${dialog} optgroup'), group => [
				group.label, Array.from(group.children, option => option.textContent.trim())
			])`),
			[
				["One-time", ["After a delay"]],
				["Recurring", ["Hourly", "Daily", "Weekdays", "Weekly", "Fixed interval", "Cron schedule"]],
				["Session activity", ["When the session goes idle"]],
			],
		);
		await select(b, `${dialog} select:has(option[value="weekly"])`, "weekly");
		await shot(b, "2-editor");
		await b.click(`${dialog} button[type="submit"]`);
		await b.wait(`document.querySelectorAll("[data-automation-row]").length === 6`);
		const [created] = (await overview(world, (rows) => rows.some((row) => row.name === "Release check"))).filter(
			(row) => row.name === "Release check",
		);
		assert.equal(created?.paused, true);
		assert.deepEqual(created?.workflow?.action, { kind: "prompt", prompt: "Check the release checklist." });
		assert.equal(created?.workflow?.trigger.kind, "cron");
		await b.click(`[data-automation-manage="${created?.schedule}"]`);
		await chooseMenuItem(b, "Edit automation");
		await b.wait(`document.querySelector("${dialog}")?.textContent.includes("Edit automation")`);
		assert.equal(
			await b.evaluate(`document.querySelector('${dialog} select:has(option[value="weekly"])').value`),
			"weekly",
		);
		await b.evaluate(
			`(() => { const name = document.querySelector('${dialog} input[id$="-name"]'); name.focus(); name.setSelectionRange(name.value.length, name.value.length); })()`,
		);
		await b.call("Input.insertText", { text: " updated" });
		await b.click(`${dialog} button[type="submit"]`);
		await b.wait(`document.querySelector("${dialog}") === null`);
		const edited = (await overview(world, (rows) => rows.some((row) => row.name === "Release check updated"))).find(
			(row) => row.schedule === created?.schedule,
		);
		assert.deepEqual(edited?.workflow?.trigger, created?.workflow?.trigger);
		assert.deepEqual(edited?.workflow?.action, created?.workflow?.action);
		assert.equal(edited?.nextAt, created?.nextAt);
		const editedMenu = `[data-automation-manage="${edited?.schedule}"]`;
		await b.click(editedMenu);
		await chooseMenuItem(b, "Resume");
		await overview(world, (rows) => rows.some((row) => row.schedule === edited?.schedule && !row.paused));
		await b.click(editedMenu);
		await chooseMenuItem(b, "Pause");
		await overview(world, (rows) => rows.some((row) => row.schedule === edited?.schedule && row.paused));
		await b.click(`[data-detail-row="${edited?.schedule}"]`);
		await b.wait(heading("Release check updated"));
		await b.wait(
			`document.querySelector("[data-automation-section]")?.textContent.includes("Check the release checklist.")`,
		);
		await b.escape();
		await b.wait(heading("Automations"));

		await b.click(openDetails("Review of PR #412"));
		await b.wait(heading("Review of PR #412"));
		await b.escape();
		await b.wait(heading("Automations"));
		const overviewLayout = async () =>
			Promise.all(
				[
					"[data-automation-section] header button",
					'[aria-label="Automation views"]',
					"#automation-search",
					"[data-automation-section] table",
				].map(async (selector) => {
					const { x, y, width } = await b.box(selector);
					return { x, y, width };
				}),
			);
		const automationsLayout = await overviewLayout();
		await press(b, "Runs");
		await b.wait(heading("Runs"));
		await b.wait(`document.querySelector('[aria-label="Search runs"]')`);
		await b.wait(`document.querySelectorAll('[data-detail-row]').length === 2`);
		assert.deepEqual(
			await overviewLayout(),
			automationsLayout,
			"switching views keeps the controls and table aligned",
		);
		await shot(b, "5-runs");
		await checkFilterDismissal(b);
		await press(b, "New automation");
		await b.wait(`document.querySelector('${dialog} select')?.options.length > 1`);
		await select(b, `${dialog} select`, review);
		const command = `${dialog} textarea[id$="-command"]`;
		await b.wait(`document.querySelector(${JSON.stringify(command)})?.disabled === false`);
		await b.type(command, "echo confirmation-fixture");
		await press(b, "Test precheck…");
		const confirm = "[data-things-confirm]";
		await b.wait(`document.querySelector('${confirm}')?.textContent.includes('Test the precheck?')`);
		await b.click("[data-things-confirm-cancel]");
		await b.wait(`document.querySelector('${confirm}') === null`);
		assert.equal(await b.evaluate(`document.querySelector('${dialog} pre') === null`), true);
		await press(b, "Test precheck…");
		await b.click("[data-things-confirm-go]");
		await b.wait(`document.querySelector('${dialog} pre')?.textContent.trim() === 'confirmation-fixture'`);
		await press(b, "Cancel");
		await b.wait(`document.querySelector('${confirm}')?.textContent.includes('Discard unsaved changes?')`);
		await b.click("[data-things-confirm-cancel]");
		await b.wait(`document.querySelector('${confirm}') === null`);
		assert.equal(
			await b.evaluate(`document.querySelector(${JSON.stringify(command)}).value`),
			"echo confirmation-fixture",
		);
		await press(b, "Cancel");
		await b.click("[data-things-confirm-go]");
		await b.wait(`document.querySelector('${dialog}') === null`);
		await b.wait(heading("Runs"));

		await sharp(b, PHONE);
		await b.reload();
		await b.click("[data-coding-rail-open]");
		await b.settled("[data-coding-drawer]");
		await b.click("[data-coding-drawer] [data-automation-nav]");
		await b.wait(`document.querySelector("[data-coding-drawer]") === null`);
		await b.click(openDetails("Call the dentist"));
		await b.wait(heading("Call the dentist"));
		assert.equal(await b.evaluate(`document.documentElement.scrollWidth <= window.innerWidth`), true);
		await shot(b, "4-details-phone");

		await sharp(b, DESKTOP);
		await page.open("/?app=pi.coding.app");
		await b.click("[data-automation-nav]");
		await b.click(openDetails("Tweets from @badlogicgames"));
		await b.wait(heading("Tweets from @badlogicgames"));
		await shot(b, "3-details");
		await press(b, "All runs →");
		await b.wait(heading("Runs"));
		await b.wait(`document.querySelectorAll('[data-detail-row]').length === 1`);
		await b.click('[data-detail-row]:not([data-detail-row=""])');
		await b.wait(`document.querySelector("[data-automation-section]")?.textContent.includes("Actual start")`);
		await shot(b, "6-run-detail");
		await b.click("[data-automation-section] details > summary");
		await b.wait(
			`document.querySelector("[data-automation-section] details[open]")?.textContent.includes("No precheck diagnostics available.")`,
		);
		await b.evaluate(
			`Array.from(document.querySelectorAll("[data-automation-section] a")).find(a => a.textContent.trim() === "Open session").click()`,
		);
		await b.wait(`document.body.textContent.includes("Nothing that needs an answer from you.")`);
		await b.wait(`document.body.textContent.includes("Schedule: Tweets from @badlogicgames")`);
		await shot(b, "7-session");

		const tools = await page.server.host.get(OneThing, { kind: AutomationToolsKind.name }, context);
		const thing = await until(tools.thing, (id) => id !== "", within("the Automation tools", context));
		await page.open(`/at/w/${review}/t/${thing}/settings?from=pi.coding.app`);
		await b.wait(`document.querySelector("[data-switches-settings]") !== null`);
		assert.equal(await b.evaluate(`document.querySelector('section[aria-label="Automation"]') === null`), true);
		const pages = await page.server.host.get(OneThing, { kind: AutomationsPageKind.name }, context);
		const automations = await until(pages.thing, (id) => id !== "", within("Automations", context));
		await page.open(`/at/w/${review}/t/${automations}/settings?from=pi.coding.app`);
		const settings = 'section[aria-label="Automation"]';
		await b.wait(`document.querySelector('${settings}')?.textContent.includes("Release check updated")`);
	} finally {
		delete process.env.AUTOMATION_ONCE_LEAD_MS;
		await page.close(context);
		await rm(plugin, { recursive: true, force: true });
	}
});

/** The plugin's own files in a folder of their own (see `e2e.test.ts`). */
async function pluginCopy(): Promise<string> {
	const copy = await mkdtemp(join(tmpdir(), "automation-shots-"));
	for (const name of await readdir(ROOT))
		if (/\.(ts|tsx|json|md|css)$/.test(name) && name !== "package-lock.json")
			await cp(join(ROOT, name), join(copy, name));
	return copy;
}

/** The server, its owner and its Pi. */
type World = { readonly t: TestServer; readonly owner: PagePerson; readonly pi: WorkspaceId };

/** The Pi's root place. */
function piOf(t: TestServer): Promise<WorkspaceId> {
	return t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
}

/** Runs `fn` as the owner, over a link signed in as them. */
async function asOwner<T>(world: World, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return (await world.t.client(world.owner, context)).root(fn, context);
}

/** New sessions in Pi start on a faux model answering `answers`. */
async function sessionsAnswer(world: World, answers: readonly string[]): Promise<void> {
	const provider = await testModelProvider(
		world.t,
		{ workspace: world.pi, by: world.owner, script: answers },
		context,
	);
	const defaults = await until(
		(await world.t.host.get(OneThing, { kind: SessionDefaultsKind.name }, context)).thing,
		(id) => id !== "",
		within("Pi's session defaults", context),
	);
	await asOwner(world, async (ctx) => {
		const ref = await ctx.get(SessionDefaultsKind.contract, {
			workspace: world.pi,
			thing: ids.thing(defaults, SessionDefaultsKind),
		});
		await withTicks(ref, "edit")!.setFields(
			{ model: { provider, model: ids.model("faux-1"), thinking: "off" } },
			ctx,
		);
	});
}

/** A new session in Pi, made by the owner. */
function newSession(world: World, name: string): Promise<SessionId> {
	return world.t.host.root(async (ctx) => {
		const { workspace } = await makeWorkspace(
			await ctx.get(Things, {}),
			SessionWorkspace,
			{ workspace: world.pi, name, input: {}, by: { kind: "person", person: world.owner.person } },
			ctx,
		);
		return sessionOf(workspace);
	}, context);
}

/** Sends `text` to session `session`'s agent as the owner. */
function say(world: World, session: SessionId, text: string): Promise<void> {
	return asOwner(world, async (ctx) => {
		const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
		const [row] = (await until(things.list, (list) => list.rows.length > 0, within("the agent's row", ctx))).rows;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
		const main = (await until(agent.main, (key) => key !== null, within("the agent's main", ctx)))!;
		const feed = await ctx.get(AgentConversation, { session, conversation: main });
		await withTicks(feed, "send")!.submit({ parts: [text], whenBusy: "followUp", requestId: uuidv7() }, ctx);
	});
}

/** The owners' overview's rows, once they pass `test`. */
function overview(world: World, test: (rows: readonly ScheduleRow[]) => boolean): Promise<readonly ScheduleRow[]> {
	return asOwner(world, async (ctx) => {
		const ref = await ctx.get(AutomationOverview, {});
		return (await until(ref.schedules, (value) => test(value.rows), within("the schedules", ctx))).rows;
	});
}

/** Sizes the page as `viewport` at twice its pixels, so the images stay sharp on a high-density screen. */
async function sharp(b: Browser, viewport: Viewport): Promise<void> {
	await b.size(viewport);
	await b.call("Emulation.setDeviceMetricsOverride", {
		width: viewport.width,
		height: viewport.height,
		deviceScaleFactor: 2,
		mobile: viewport.phone,
	});
}

async function checkFilterDismissal(b: Browser): Promise<void> {
	const open = `document.querySelector('[data-automation-filters]')`;
	await press(b, "Filters");
	await b.wait(open);
	await b.escape();
	await b.wait(`!${open}`);
	await press(b, "Filters");
	await b.wait(open);
	await b.click("#automation-search");
	await b.wait(`!${open}`);
}

async function press(b: Browser, label: string): Promise<void> {
	const button = `Array.from(document.querySelectorAll('button')).find(item => item.textContent.trim() === ${JSON.stringify(label)} && item.offsetWidth > 0)`;
	await b.wait(button);
	await b.evaluate(`${button}.click()`);
}

async function chooseMenuItem(b: Browser, label: string): Promise<void> {
	const item = `Array.from(document.querySelectorAll('[role="menuitem"]')).find(item => item.textContent.trim() === ${JSON.stringify(label)})`;
	await b.wait(item);
	await b.evaluate(`${item}.click()`);
}

/** Selects a native option and emits the same bubbling change React receives from the browser. */
async function select(b: Browser, selector: string, value: string): Promise<void> {
	await b.evaluate(
		`(() => { const field = document.querySelector(${JSON.stringify(selector)}); field.value = ${JSON.stringify(value)}; field.dispatchEvent(new Event("change", { bubbles: true })); })()`,
	);
}

/** Saves the viewport as `<name>.png` in `AUTOMATION_SHOTS`. */
async function shot(b: Browser, name: string): Promise<void> {
	const { data } = (await b.call("Page.captureScreenshot", {
		format: "png",
	})) as { readonly data: string };
	await writeFile(join(SHOTS!, `${name}.png`), Buffer.from(data, "base64"));
}
