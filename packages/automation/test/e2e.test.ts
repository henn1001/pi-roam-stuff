// The plugin end to end: a real Pi Roam server with this plugin and a faux model. A session's agent schedules a task
// due at once with its tools; the server sends the task to the session as the plugin's input, the agent answers it,
// and the schedule moves to its next slot. A one-off runs once at its time and stays done; run now runs it again, a
// resume is refused, and the agent's change moves it or makes it repeat. The owners' overview lists it and runs, pauses,
// resumes and deletes it; a person who is no owner is refused; another session's agent can't touch it. One server per
// case.

import assert from "node:assert/strict";
import { appendFile, cp, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, it } from "node:test";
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
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { inputAuthor } from "@earendil-works/pi-roam/v1/harness";
import { makeWorkspace, OneThing, Things } from "@earendil-works/pi-roam/v1/server";
import {
	AgentConversation,
	AgentKind,
	SessionDefaultsKind,
	SessionWorkspace,
} from "@earendil-works/pi-roam/v1/sessions";
import {
	callAnswer,
	ids,
	owner as machineOwner,
	type PagePerson,
	person,
	TEST_MODEL_PROVIDER,
	type TestServer,
	testModelProvider,
	testServer,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import type { ConversationView, EntryRecord } from "@earendil-works/pi-roam/v1/web";
import { AutomationOverview, type ScheduleRow } from "../own.ts";
import { PromptWorker, type WorkflowDefinition, WorkflowSettings } from "../workflow.ts";
import { automationClock, nameAutomationTick } from "./fixtures/automation-clock.ts";
import { Gate } from "./fixtures/gate/contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const MINUTE = 60_000;

/**
 * The plugin's own files in a folder of their own: the repository can't be a test server's plugin, as Pi Roam's
 * built-in plugins under its `node_modules` would lie inside it.
 */
async function pluginCopy(): Promise<string> {
	const copy = await mkdtemp(join(tmpdir(), "automation-plugin-"));
	await mkdir(copy, { recursive: true });
	for (const name of await readdir(ROOT))
		if (/\.(ts|tsx|json|md)$/.test(name) && name !== "package-lock.json")
			await cp(join(ROOT, name), join(copy, name));
	await nameAutomationTick(copy);
	return copy;
}

/** A code mode answer running `code`. */
function script(code: string): string {
	return callAnswer("codemode", { code });
}

/** The first session's agent: schedules "News" every hour, due a minute ago, then answers each run. */
const firstScript = () => [
	script(
		"return await tools.henn1001__automation__tools__schedule({ name: 'News', prompt: 'Check the news', " +
			`every: '1h', first: ${JSON.stringify(new Date(clock.now - MINUTE).toISOString())} });`,
	),
	"Scheduled.",
	"Report: nothing new.",
];

let t: TestServer;
let owner: PagePerson;
let pi: WorkspaceId;
let plugin: string;
let clock: ReturnType<typeof automationClock>;

/** Runs `fn` as `who`, over a link signed in as them. */
async function as<T>(who: PagePerson, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>): Promise<T> {
	return (await t.client(who, context)).root(fn, context);
}

/** New sessions in Pi start on a faux model answering `script`. */
async function sessionsAnswer(script: readonly string[]): Promise<void> {
	const provider = await testModelProvider(t, { workspace: pi, by: owner, script }, context);
	const defaults = await until(
		(await t.host.get(OneThing, { kind: SessionDefaultsKind.name }, context)).thing,
		(id) => id !== "",
		within("Pi's session defaults", context),
	);
	await as(owner, async (ctx) => {
		const ref = await ctx.get(SessionDefaultsKind.contract, {
			workspace: pi,
			thing: ids.thing(defaults, SessionDefaultsKind),
		});
		await withTicks(ref, "edit")!.setFields(
			{ model: { provider, model: ids.model("faux-1"), thinking: "off" } },
			ctx,
		);
	});
}

/** A new session in Pi, made by the owner. */
function newSession(name: string): Promise<SessionId> {
	return t.host.root(async (ctx) => {
		const { workspace } = await makeWorkspace(
			await ctx.get(Things, {}),
			SessionWorkspace,
			{ workspace: pi, name, input: {}, by: { kind: "person", person: owner.person } },
			ctx,
		);
		return sessionOf(workspace);
	}, context);
}

/** Runs `fn` on session `session`'s main conversation, as the owner. */
function onMain<T>(
	session: SessionId,
	fn: (feed: Awaited<ReturnType<typeof mainFeed>>, ctx: Ctx<PiRoamPrincipal>) => Promise<T>,
): Promise<T> {
	return as(owner, async (ctx) => fn(await mainFeed(session, ctx), ctx));
}

/** Session `session`'s main conversation. */
async function mainFeed(session: SessionId, ctx: Ctx<PiRoamPrincipal>) {
	const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const [row] = (await until(things.list, (list) => list.rows.length > 0, within("A's row", ctx))).rows;
	const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
	const main = (await until(agent.main, (key) => key !== null, within("A's main", ctx)))!;
	return ctx.get(AgentConversation, { session, conversation: main });
}

/** Sends `text` to session `session`'s agent as the owner. */
function say(session: SessionId, text: string): Promise<void> {
	return onMain(session, async (feed, ctx) => {
		await withTicks(feed, "send")!.submit({ parts: [text], whenBusy: "followUp", requestId: uuidv7() }, ctx);
	});
}

/** Waits until session `session`'s main conversation holds `count` inputs from the plugin, each answered. */
function pluginInputs(session: SessionId, count: number): Promise<readonly EntryRecord[]> {
	return onMain(session, async (feed, ctx) => {
		const read = withTicks(feed, "read")!;
		const ofPlugin = (view: ConversationView | null) =>
			(view?.entries ?? []).filter((entry) => {
				const author = inputAuthor(entry);
				return author?.kind === "plugin" && author.plugin === "henn1001.automation";
			});
		const view = (await until(
			read.view,
			(value) => {
				const view = value as ConversationView | null;
				const inputs = ofPlugin(view);
				const last = view?.entries.at(-1);
				return inputs.length >= count && last?.kind === "pi.assistant";
			},
			within(`${count} runs`, ctx),
		)) as ConversationView | null;
		return ofPlugin(view);
	});
}

/** The owners' overview's rows, once `test` holds. */
function overview(test: (rows: readonly ScheduleRow[]) => boolean, what: string): Promise<readonly ScheduleRow[]> {
	return as(owner, async (ctx) => {
		const ref = await ctx.get(AutomationOverview, {});
		return (await until(ref.schedules, (value) => test(value.rows), within(what, ctx))).rows;
	});
}

beforeEach(async (test) => {
	assert.ok("mock" in test);
	clock = automationClock(test.mock);
	plugin = await pluginCopy();
	const gated = test.name.startsWith("gated:") ? [join(ROOT, "test/fixtures/gate")] : [];
	t = await testServer(
		{
			plugins: [plugin, TEST_MODEL_PROVIDER, ...gated],
			idleMs: gated.length ? 30_000 : undefined,
		},
		context,
	);
	owner = await machineOwner(t, context);
	pi = await t.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
});

afterEach(async () => {
	delete process.env.AUTOMATION_ONCE_LEAD_MS;
	await t?.close(context);
	if (plugin !== undefined) await rm(plugin, { recursive: true, force: true });
});

it("runs a schedule the agent made: its task reaches the session as the plugin's input, then its next slot", async () => {
	await sessionsAnswer(firstScript());
	const session = await newSession("News desk");
	const before = Date.now();
	await say(session, "Check the news every hour");
	await overview((rows) => rows.length === 1, "schedule created");
	await clock.nextTick();
	const [input] = await pluginInputs(session, 1);
	const text = JSON.stringify(input!.model);
	assert.match(text, /Scheduled task \\"News\\"/);
	assert.match(text, /Check the news/);
	assert.match(text, /run 1, previous run none/);
	assert.match(text, /nothing worth reporting, answer with exactly NO_REPLY/);
	const [row] = await overview((rows) => rows[0]?.runs === 1, "the run written");
	assert.equal(row!.session, session);
	assert.equal(row!.lastError, "");
	// Due a minute before it was made: the next slot is that slot plus one hour.
	assert.ok(row!.nextAt > before + 58 * MINUTE && row!.nextAt < Date.now() + 60 * MINUTE, `nextAt ${row!.nextAt}`);
});

it("lets the owners run, pause, resume and delete any schedule", async () => {
	await sessionsAnswer(firstScript());
	const session = await newSession("News desk");
	await say(session, "Check the news every hour");
	await overview((rows) => rows.length === 1, "schedule created");
	await clock.nextTick();
	const [row] = await overview((rows) => rows[0]?.runs === 1, "the first run");
	const schedule = row!.schedule;
	await as(owner, async (ctx) => (await ctx.get(AutomationOverview, {})).run({ schedule }, ctx));
	await pluginInputs(session, 2);
	// Run now keeps the next slot.
	const [ran] = await overview((rows) => rows[0]?.runs === 2, "the second run");
	assert.equal(ran!.nextAt, row!.nextAt);
	await as(owner, async (ctx) => (await ctx.get(AutomationOverview, {})).pause({ schedule }, ctx));
	await overview((rows) => rows[0]?.paused === true, "paused");
	await as(owner, async (ctx) => (await ctx.get(AutomationOverview, {})).resume({ schedule }, ctx));
	const [resumed] = await overview((rows) => rows[0]?.paused === false, "resumed");
	assert.equal(resumed!.nextAt, row!.nextAt);
	await as(owner, async (ctx) => (await ctx.get(AutomationOverview, {})).remove({ schedule }, ctx));
	await overview((rows) => rows.length === 0, "deleted");
});

/** A code mode answer making the one-off "Reminder", due 1.5 s from when it runs. */
const reminder = () =>
	script(
		"return await tools.henn1001__automation__tools__schedule({ name: 'Reminder', prompt: 'Remind me to call Ann', " +
			`first: ${JSON.stringify(new Date(clock.now + 1500).toISOString())} });`,
	);

/** Session `session`'s main conversation once `test` holds of its entries. */
function entriesOf(session: SessionId, test: (entries: readonly EntryRecord[]) => boolean, what: string) {
	return onMain(session, async (feed, ctx) => {
		const read = withTicks(feed, "read")!;
		const view = (await until(
			read.view,
			(value) => test((value as ConversationView | null)?.entries ?? []),
			within(what, ctx),
		)) as ConversationView | null;
		return view?.entries ?? [];
	});
}

it("runs a one-off once at its time and keeps it done: run now runs it again, resume is refused", async () => {
	// The tests' lead: a one-off may be set half a second ahead (the agents' is a minute).
	process.env.AUTOMATION_ONCE_LEAD_MS = "500";
	await sessionsAnswer([reminder(), "Scheduled.", "Reminder: call Ann.", "Reminder again: call Ann."]);
	const session = await newSession("Reminders");
	await say(session, "Remind me in a bit to call Ann");
	const [made] = await overview((rows) => rows.length === 1, "the one-off made");
	assert.equal(made!.every, 0);
	assert.equal(made!.runs, 0);
	await clock.nextTick();
	const [input] = await pluginInputs(session, 1);
	const text = JSON.stringify(input!.model);
	assert.match(text, /Scheduled task \\"Reminder\\"/);
	assert.match(text, /one-off task, previous run none/);
	assert.doesNotMatch(text, /every|run 1/);
	const [ran] = await overview((rows) => rows[0]?.runs === 1, "the one-off's run");
	// Done: no next run, and it ran at its time, not when it was made.
	assert.equal(ran!.nextAt, 0);
	assert.equal(ran!.lastError, "");
	assert.ok(ran!.lastAt >= made!.madeAt + 1000, `ran ${ran!.lastAt - made!.madeAt} ms after it was made`);
	// The schedule tool's answer said when it runs.
	const entries = await entriesOf(session, (all) => all.length > 0, "the schedule tool's answer");
	assert.match(JSON.stringify(entries), /once at 20\d\d-/);
	const schedule = ran!.schedule;
	await as(owner, async (ctx) => (await ctx.get(AutomationOverview, {})).run({ schedule }, ctx));
	await pluginInputs(session, 2);
	const [again] = await overview((rows) => rows[0]?.runs === 2, "run now on the done one-off");
	assert.equal(again!.nextAt, 0);
	await assert.rejects(
		as(owner, async (ctx) => (await ctx.get(AutomationOverview, {})).resume({ schedule }, ctx)),
		/one-off that ran and is done/,
	);
	await assert.rejects(
		as(owner, async (ctx) => (await ctx.get(AutomationOverview, {})).pause({ schedule }, ctx)),
		/one-off that ran and is done/,
	);
	// Still done, run twice: nothing ran it by itself.
	assert.equal((await pluginInputs(session, 2)).length, 2);
	const [after] = await overview((rows) => rows.length === 1, "the one-off kept");
	assert.equal(after!.runs, 2);
	assert.equal(after!.nextAt, 0);
	assert.equal(after!.paused, false);
});

it("moves a done one-off to a new time, where it runs again, and makes it repeat with an interval", async () => {
	process.env.AUTOMATION_ONCE_LEAD_MS = "500";
	const tools = "tools.henn1001__automation__tools__";
	const mine = `(await ${tools}list({})).schedules[0].schedule`;
	await sessionsAnswer([
		reminder(),
		"Scheduled.",
		script(
			`return await ${tools}change({ schedule: ${mine}, next: ${JSON.stringify(new Date(Math.floor(clock.now / MINUTE) * MINUTE + MINUTE + 1500).toISOString())} });`,
		),
		"Moved.",
		script(`return await ${tools}change({ schedule: ${mine}, every: '1h' });`),
		"Repeats now.",
	]);
	const session = await newSession("Reminders");
	await say(session, "Remind me in a bit to call Ann");
	await overview((rows) => rows.length === 1, "reminder created");
	await clock.nextTick();
	await overview((rows) => rows[0]?.runs === 1 && rows[0].nextAt > 0, "reminder moved");
	await clock.nextTick();
	const before = Date.now();
	const [repeating] = await overview((rows) => rows[0]?.every === 60, "the one-off repeating");
	assert.equal(repeating!.runs, 2);
	assert.ok(repeating!.nextAt > before + 58 * MINUTE, `nextAt ${repeating!.nextAt}`);
	const entries = await entriesOf(
		session,
		(all) => JSON.stringify(all).includes("Repeats now."),
		"the agent's last answer",
	);
	assert.match(JSON.stringify(entries), /every 1h/);
});

it("refuses the overview to a person who is no owner", async () => {
	const ann = await person(t, { name: "Ann", in: [pi], role: "admin" }, context);
	await assert.rejects(
		as(ann, async (ctx) => {
			const ref = await ctx.get(AutomationOverview, {});
			await until(ref.schedules, () => true, within("the overview", ctx));
		}),
	);
});

it("keeps another session's agent off a schedule: unknown to it, unchanged", async () => {
	await sessionsAnswer(firstScript());
	const first = await newSession("News desk");
	await say(first, "Check the news every hour");
	await overview((rows) => rows.length === 1, "schedule created");
	await clock.nextTick();
	const [row] = await overview((rows) => rows[0]?.runs === 1, "the first run");
	await sessionsAnswer([
		script(
			"try { await tools.henn1001__automation__tools__pause({ schedule: " +
				`${JSON.stringify(row!.schedule)} }); return 'paused'; } catch (error) { return 'refused: ' + error.message; }`,
		),
		"Done.",
	]);
	const second = await newSession("Elsewhere");
	await say(second, "Pause the news");
	const answered = await onMain(second, async (feed, ctx) => {
		const read = withTicks(feed, "read")!;
		return (await until(
			read.view,
			(value) =>
				(value as ConversationView | null)?.entries.some(
					(entry) => entry.kind === "pi.assistant" && JSON.stringify(entry.model).includes("Done."),
				) ?? false,
			within("the second agent's answer", ctx),
		)) as ConversationView | null;
	});
	assert.match(JSON.stringify(answered?.entries), /refused: [^"]*no schedule/);
	const [after] = await overview((rows) => rows.length === 1, "the schedule");
	assert.equal(after!.paused, false);
});

it("stores one workflow action within a Configure-gated session", async () => {
	const session = await newSession("Workflow settings");
	const definition: WorkflowDefinition = {
		name: "Alarm",
		trigger: { kind: "idle", minutes: 30 },
		action: { kind: "prompt", prompt: "Check the alarm" },
	};
	const schedule = await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		const made = await settings.save({ definition }, ctx);
		assert.equal(made.enabled, false);
		assert.equal((await settings.enable({ schedule: made.schedule, enabled: true }, ctx)).enabled, true);
		assert.equal((await settings.enable({ schedule: made.schedule, enabled: false }, ctx)).enabled, false);
		return made.schedule;
	});
	await appendFile(join(plugin, "server.ts"), "\nconsole.info('workflow settings test reload');\n");
	await t.apply(context);
	const stranger = await person(t, { name: "Stranger", in: [] }, context);
	await assert.rejects(
		as(stranger, async (ctx) => {
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure");
			if (settings === undefined) throw new Error("Configure access required");
			await settings.enable({ schedule, enabled: true }, ctx);
		}),
		/Configure access required/,
	);
	await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		assert.deepEqual((await settings.list({}, ctx))[0]?.definition, definition);
		await settings.remove({ schedule }, ctx);
		assert.deepEqual(await settings.list({}, ctx), []);
	});
});

it("gated: accepts a queued one-shot prompt without waiting for the active turn", async () => {
	await sessionsAnswer(["Active answer", "Scheduled answer"]);
	const session = await newSession("Busy prompt target");
	const definition: WorkflowDefinition = {
		name: "A due workflow",
		trigger: { kind: "delay", minutes: 1 },
		action: { kind: "prompt", prompt: "Scheduled follow-up" },
	};
	await say(session, "Active prompt");
	await t.host.root(
		async (ctx) => (await ctx.get(Gate, { session })).wait({}, within("active turn held", ctx)),
		context,
	);
	await enableDueWorkflow(session, definition);
	const [row] = await overview((rows) => rows[0]?.outcome === "accepted", "queued prompt admission");
	assert.equal(row?.nextAt, 0);
	await t.host.root(async (ctx) => {
		const gate = await ctx.get(Gate, { session });
		assert.equal(await gate.queuedInputs({}, ctx), 1);
		await gate.unblock({}, ctx);
	}, context);
	const inputs = await pluginInputs(session, 1);
	assert.equal(inputs.length, 1);
	assert.match(JSON.stringify(inputs[0]?.model), /Scheduled follow-up/);
});

async function enableDueWorkflow(session: SessionId, definition: WorkflowDefinition) {
	await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		const { schedule } = await settings.save({ definition }, ctx);
		await settings.enable({ schedule, enabled: true }, ctx);
	});
	await clock.nextTick();
	await clock.nextTick();
}

it("skips archived and removes deleted sessions when their workflows become due", async () => {
	const archived = await newSession("Archived target");
	const removed = await newSession("Removed target");
	const definition: WorkflowDefinition = {
		name: "Should not send",
		trigger: { kind: "delay", minutes: 1 },
		action: { kind: "prompt", prompt: "Unexpected prompt" },
	};
	const scheduled = await as(owner, async (ctx) => {
		const make = async (session: SessionId, enabled: boolean) => {
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			const { schedule } = await settings.save({ definition }, ctx);
			if (enabled) await settings.enable({ schedule, enabled }, ctx);
			return schedule;
		};
		const archivedSchedule = await make(archived, true);
		const removedSchedule = await make(removed, true);
		const move = withTicks(await ctx.get(Workspace, { workspace: pi }), "move")!;
		await move.archiveWorkspace({ workspace: archived as unknown as WorkspaceId, archived: true }, ctx);
		await move.removeWorkspace({ workspace: removed as unknown as WorkspaceId }, ctx);
		return { archivedSchedule, removedSchedule };
	});
	await clock.nextTick();
	await clock.nextTick();
	const rows = await overview(
		(items) =>
			items.some((row) => row.schedule === scheduled.archivedSchedule && row.lastError === "Session archived") &&
			!items.some((row) => row.schedule === scheduled.removedSchedule),
		"archived skip and deleted schedule removal",
	);
	assert.equal(rows.find((row) => row.schedule === scheduled.archivedSchedule)?.nextAt, 0);
});

it("gated: After idle waits for new main input and does not re-arm on restart", async () => {
	await sessionsAnswer(["Recurring answer", "A brief independent answer", "Recurring answer", "Recurring answer"]);
	const session = await newSession("Recurring idle");
	const definition: WorkflowDefinition = {
		name: "Recurring idle",
		trigger: { kind: "idle", minutes: 1 },
		action: { kind: "prompt", prompt: "Idle prompt" },
	};
	await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		const { schedule } = await settings.save({ definition }, ctx);
		await settings.enable({ schedule, enabled: true }, ctx);
	});
	const advance = async (ms: number) => {
		await t.host.root(async (ctx) => (await ctx.get(Gate, { session })).advanceIdleClock({ ms }, ctx), context);
		await clock.advanceTo(clock.now + ms);
	};
	const waiting = (runs: number) =>
		overview(
			(rows) => rows[0]?.runs === runs && !rows[0].inFlight && rows[0].nextAt > Date.now(),
			`idle check after ${runs} occurrences`,
		);
	await advance(55_000);
	await waiting(0);
	await advance(MINUTE);
	await t.host.root(async (ctx) => {
		const gate = await ctx.get(Gate, { session });
		await gate.wait({}, within("first idle occurrence admitted", ctx));
	}, context);
	// The pending turn still blocks idle after settlement.
	await waiting(1);
	await advance(MINUTE);
	await waiting(1);
	await t.host.root(async (ctx) => (await ctx.get(Gate, { session })).unblock({}, ctx), context);
	await pluginInputs(session, 1);
	await advance(MINUTE);
	await waiting(1);
	await advance(30_000);
	await say(session, "Brief independent activity");
	await entriesOf(
		session,
		(entries) => JSON.stringify(entries).includes("A brief independent answer"),
		"brief intervening run completed",
	);
	await advance(30_000);
	await waiting(1);
	await advance(MINUTE);
	await waiting(2);
	await pluginInputs(session, 2);
	t = await t.restart(context);
	await advance(300_000);
	await waiting(2);
	await t.host.root(async (ctx) => (await ctx.get(Gate, { session })).unblock({}, ctx), context);
	await advance(MINUTE);
	await waiting(2);
	await t.host.root(async (ctx) => (await ctx.get(Gate, { session })).continueMain({}, ctx), context);
	await waiting(2);
	await advance(MINUTE);
	await waiting(3);
	assert.equal((await pluginInputs(session, 3)).length, 3);
});

it("gated: full-session idle still sees a real subagent after the main turn answers", async () => {
	await sessionsAnswer([
		script('return await tools.pi__subagents__tools__spawn({name:"Reviewer",task:"Respond.",wait:false});'),
		"Parent finished",
	]);
	const session = await newSession("Subagent activity");
	const idle = () => t.host.root(async (ctx) => (await ctx.get(PromptWorker, { session })).idle({}, ctx), context);
	await t.host.root(async (ctx) => {
		const root = await (await ctx.get(PromptWorker, { session })).main({}, ctx);
		assert.ok(root);
		await (await ctx.get(Gate, { session })).blockOutside({ root }, ctx);
	}, context);
	await idle();
	await say(session, "Start a reviewer and report back now");
	await t.host.root(
		async (ctx) => (await ctx.get(Gate, { session })).wait({}, within("subagent in flight", ctx)),
		context,
	);
	await entriesOf(session, (entries) => JSON.stringify(entries).includes("Parent finished"), "parent answered");
	assert.equal((await idle()).busy, true);
	await t.host.root(async (ctx) => (await ctx.get(Gate, { session })).unblock({}, ctx), context);
});

for (const { phase, minute, outcome, source } of [
	{ phase: 5_000, minute: 2, outcome: "accepted", source: "scheduled" },
	{ phase: 5_000, minute: 3, outcome: "skip", source: "catch-up" },
	{ phase: 0, minute: 2, outcome: "accepted", source: "catch-up" },
] as const) {
	it(`checks one-minute grace at minute ${minute} for a slot at 01:${phase ? "05" : "00"}`, async () => {
		clock.now = Math.floor(clock.now / MINUTE) * MINUTE + phase;
		const start = clock.now - phase;
		await sessionsAnswer(["Manual answer", "Scheduled answer"]);
		const session = await newSession("Grace boundary");
		await overview((rows) => rows.length === 0, "empty schedule store");
		assert.equal(clock.armedAt, undefined, "no work, no timer");
		const schedule = await as(owner, async (ctx) => {
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			const saved = await settings.save(
				{
					definition: {
						name: "Grace boundary",
						trigger: { kind: "delay", minutes: 1 },
						action: { kind: "prompt", prompt: "Grace check" },
						graceMinutes: 1,
					},
				},
				ctx,
			);
			return saved.schedule;
		});
		assert.equal(clock.armedAt, undefined, "paused work does not arm a timer");
		await as(owner, async (ctx) => (await ctx.get(AutomationOverview, {})).run({ schedule }, ctx));
		await pluginInputs(session, 1);
		assert.equal(clock.now, start + phase, "manual dispatch did not advance the clock");
		await overview((rows) => rows[0]?.runs === 1 && !rows[0].inFlight, "manual run settled");
		assert.equal(clock.armedAt, undefined);
		await as(owner, async (ctx) => {
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			await settings.enable({ schedule, enabled: true }, ctx);
		});
		if (source === "scheduled") {
			await clock.nextTick();
			assert.equal(clock.armedAt, start + 2 * MINUTE);
			await clock.advanceTo(start + MINUTE + phase);
			await overview((rows) => rows[0]?.runs === 1 && !rows[0].inFlight, "slot still waiting");
		}
		// A late callback at the inclusive boundary must still use the logical tick.
		await clock.advanceTo(start + minute * MINUTE + (phase === 0 ? 15_000 : 0));
		await as(owner, async (ctx) => {
			const ref = await ctx.get(AutomationOverview, {});
			const runs = await until(
				ref.runs,
				(rows) => rows.some((run) => run.source !== "manual" && run.outcome === outcome),
				within("automatic run settled", ctx),
			);
			const run = runs.find((entry) => entry.source !== "manual");
			assert.equal(run?.slot, start + MINUTE + phase);
			assert.equal(run?.source, source);
		});
		const [settled] = await overview((rows) => rows[0]?.nextAt === 0 && !rows[0].inFlight, "delay finished");
		if (outcome === "skip") assert.equal(settled?.lastError, "Grace expired");
		assert.equal(clock.armedAt, undefined, "settled one-shot stops the timer");
	});
}

it("runs one overdue cron prompt and advances to a future slot", async () => {
	await sessionsAnswer(["Cron answer"]);
	const session = await newSession("Calendar workflow");
	await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		const { schedule } = await settings.save(
			{
				definition: {
					name: "Calendar workflow",
					trigger: { kind: "cron", expression: "* * * * *", timeZone: "Europe/Vienna" },
					action: { kind: "prompt", prompt: "Check the calendar" },
				},
			},
			ctx,
		);
		await settings.enable({ schedule, enabled: true }, ctx);
	});
	const fixed = Math.floor(clock.now / MINUTE) * MINUTE + 5 * MINUTE;
	await clock.advanceTo(fixed);
	const [input] = await pluginInputs(session, 1);
	assert.match(JSON.stringify(input?.model), /Check the calendar/);
	const [row] = await overview((rows) => rows[0]?.outcome === "accepted", "the cron catch-up occurrence");
	assert.equal(row?.runs, 1);
	assert.equal(row?.nextAt, fixed + MINUTE);
	assert.equal(row?.workflow?.graceMinutes, 12 * 60);
	await as(owner, async (ctx) => {
		const ref = await ctx.get(AutomationOverview, {});
		const runs = await until(ref.runs, (rows) => rows[0]?.outcome === "accepted", within("cron history", ctx));
		assert.equal(runs.length, 1);
		assert.equal(runs[0]?.slot, fixed);
	});
});

it("keeps a failed precheck private and bypasses it only on manual runs", async () => {
	await sessionsAnswer(["Manual answer"]);
	const session = await newSession("Precheck target");
	const definition: WorkflowDefinition = {
		name: "Check marker",
		trigger: { kind: "delay", minutes: 5 },
		action: { kind: "prompt", prompt: "Manual precheck bypass" },
		precheck: { command: "printf private-check >&2; exit 23", timeoutSeconds: 5 },
	};
	const saved = await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		const precheck = definition.precheck!;
		const test = await settings.testPrecheck({ precheck, confirmed: true }, ctx);
		assert.equal(test.outcome, "nonzero");
		assert.equal(test.exitCode, 23);
		assert.equal(test.stderr, "private-check");
		return settings.save({ definition, confirmed: true }, ctx);
	});
	assert.equal(saved.enabled, false);
	await as(owner, async (ctx) => (await ctx.get(AutomationOverview, {})).run({ schedule: saved.schedule }, ctx));
	const [input] = await pluginInputs(session, 1);
	assert.match(JSON.stringify(input?.model), /Manual precheck bypass/);
	assert.doesNotMatch(JSON.stringify(input?.model), /private-check/);
	const [row] = await overview((rows) => rows[0]?.outcome === "accepted", "manual admission");
	assert.equal(row?.paused, true);
	assert.equal(row?.nextAt, saved.nextAt);
	await as(owner, async (ctx) => {
		const ref = await ctx.get(AutomationOverview, {});
		const runs = await until(
			ref.runs,
			(rows) => rows.some((run) => run.outcome === "accepted"),
			within("manual history", ctx),
		);
		const [run] = runs;
		assert.equal(runs.length, 1, "test precheck did not create a run");
		assert.equal(run?.source, "manual");
		assert.equal(run?.slot, undefined);
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		await settings.enable({ schedule: saved.schedule, enabled: true }, ctx);
	});
	await clock.advanceTo(Math.floor(clock.now / MINUTE) * MINUTE + 6 * MINUTE);
	await as(owner, async (ctx) => {
		const ref = await ctx.get(AutomationOverview, {});
		const runs = await until(ref.runs, (rows) => rows[0]?.outcome === "skip", within("scheduled precheck skip", ctx));
		const [run] = runs;
		assert.equal(run?.source, "scheduled");
		assert.equal(run?.conversation, undefined);
		assert.doesNotMatch(JSON.stringify(run), /private-check/);
		assert.equal((await ref.diagnostics({ run: run!.id }, ctx))?.stderr, "private-check");
		// Advancing only the wall clock leaves cleanup asleep on its real timer.
		clock.now += 30 * 86_400_000 + 1;
		assert.equal(await ref.diagnostics({ run: run!.id }, ctx), null);
		clock.now -= 30 * 86_400_000 + 1;
		assert.equal((await ref.diagnostics({ run: run!.id }, ctx))?.stderr, "private-check");
	});
	assert.equal((await pluginInputs(session, 1)).length, 1);
});
