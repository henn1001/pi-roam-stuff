// The plugin end to end: a real Pi Roam server with this plugin and a faux model. A session's agent schedules a task
// due at once with its tools; the server sends the task to the session as the plugin's input, the agent answers it,
// and the schedule moves to its next slot. A one-off runs once at its time and stays done; run now runs it again, a
// resume is refused, and the agent's change moves it or makes it repeat. The owners' overview lists it and runs, pauses,
// resumes and deletes it; a person who is no owner is refused; another session's agent can't touch it. One server per
// case.

import assert from "node:assert/strict";
import { appendFile, cp, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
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
	SessionControl,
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
import { CommandWorker } from "../command-contract.ts";
import { AutomationOverview, type ScheduleRow } from "../own.ts";
import { PromptWorker, type WorkflowDefinition, WorkflowSettings } from "../workflow.ts";
import { Gate } from "./fixtures/gate/contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const MINUTE = 60_000;

/**
 * The plugin's own files in a folder of their own: the repository can't be a test server's plugin, as Pi Roam's
 * built-in plugins under its `node_modules` would lie inside it.
 */
async function pluginCopy(root?: string): Promise<string> {
	const copy = root === undefined ? await mkdtemp(join(tmpdir(), "automation-plugin-")) : join(root, "automation");
	await mkdir(copy, { recursive: true });
	for (const name of await readdir(ROOT))
		if (/\.(ts|tsx|json|md)$/.test(name) && name !== "package-lock.json")
			await cp(join(ROOT, name), join(copy, name));
	return copy;
}

/** A code mode answer running `code`. */
function script(code: string): string {
	return callAnswer("codemode", { code });
}

/** The first session's agent: schedules "News" every hour, due a minute ago, then answers each run. */
const FIRST_SCRIPT = [
	script(
		"return await tools.henn1001__session_automation__tools__schedule({ name: 'News', prompt: 'Check the news', " +
			"every: '1h', first: new Date(Date.now() - 60000).toISOString() });",
	),
	"Scheduled.",
	"Report: nothing new.",
];

let t: TestServer;
let owner: PagePerson;
let pi: WorkspaceId;
let plugin: string;
let commandRoot: string | undefined;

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
				return author?.kind === "plugin" && author.plugin === "henn1001.session-automation";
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
	if (test.name.startsWith("commands:")) {
		commandRoot = await mkdtemp(join(homedir(), ".automation-commands-"));
		await writeFile(
			join(commandRoot, "package.json"),
			JSON.stringify({
				chord: { plugins: ["automation", "test/fixtures/commands"] },
			}),
		);
	}
	plugin = await pluginCopy(commandRoot);
	if (commandRoot !== undefined) {
		await cp(join(ROOT, "test/fixtures/commands"), join(commandRoot, "test/fixtures/commands"), { recursive: true });
		await writeFile(join(commandRoot, "command-contract.ts"), 'export * from "./automation/command-contract.ts";');
	}
	const gated = test.name.startsWith("gated:") ? [join(ROOT, "test/fixtures/gate")] : [];
	t = await testServer(
		{
			plugins: [...(commandRoot === undefined ? [plugin] : []), TEST_MODEL_PROVIDER, ...gated],
			sharedRoot: commandRoot,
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
	if (plugin !== undefined) await rm(commandRoot ?? plugin, { recursive: true, force: true });
	commandRoot = undefined;
});

it("runs a schedule the agent made: its task reaches the session as the plugin's input, then its next slot", async () => {
	await sessionsAnswer(FIRST_SCRIPT);
	const session = await newSession("News desk");
	const before = Date.now();
	await say(session, "Check the news every hour");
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
	await sessionsAnswer(FIRST_SCRIPT);
	const session = await newSession("News desk");
	await say(session, "Check the news every hour");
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
const REMINDER = script(
	"return await tools.henn1001__session_automation__tools__schedule({ name: 'Reminder', prompt: 'Remind me to call Ann', " +
		"first: new Date(Date.now() + 1500).toISOString() });",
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
	await sessionsAnswer([REMINDER, "Scheduled.", "Reminder: call Ann.", "Reminder again: call Ann."]);
	const session = await newSession("Reminders");
	await say(session, "Remind me in a bit to call Ann");
	const [made] = await overview((rows) => rows.length === 1, "the one-off made");
	assert.equal(made!.every, 0);
	assert.equal(made!.runs, 0);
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
	const tools = "tools.henn1001__session_automation__tools__";
	const mine = `(await ${tools}list({})).schedules[0].schedule`;
	await sessionsAnswer([
		REMINDER,
		"Scheduled.",
		script(`return await ${tools}change({ schedule: ${mine}, next: new Date(Date.now() + 1500).toISOString() });`),
		"Moved.",
		script(`return await ${tools}change({ schedule: ${mine}, every: '1h' });`),
		"Repeats now.",
	]);
	const session = await newSession("Reminders");
	await say(session, "Remind me in a bit to call Ann");
	await pluginInputs(session, 2);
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
	await sessionsAnswer(FIRST_SCRIPT);
	const first = await newSession("News desk");
	await say(first, "Check the news every hour");
	const [row] = await overview((rows) => rows[0]?.runs === 1, "the first run");
	await sessionsAnswer([
		script(
			"try { await tools.henn1001__session_automation__tools__pause({ schedule: " +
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

it("stores reordered workflow prompts within a Configure-gated session", async () => {
	const session = await newSession("Workflow settings");
	const definition: WorkflowDefinition = {
		name: "Alarm",
		trigger: { kind: "idle", minutes: 30 },
		actions: [
			{ kind: "prompt", prompt: "A" },
			{ kind: "prompt", prompt: "B" },
		],
	};
	const schedule = await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		const made = await settings.save({ definition }, ctx);
		assert.equal(made.enabled, false);
		await settings.save(
			{ schedule: made.schedule, definition: { ...definition, actions: [...definition.actions].reverse() } },
			ctx,
		);
		assert.deepEqual(
			(await settings.list({}, ctx))[0]?.definition.actions.map((action) =>
				action.kind === "prompt" ? action.prompt : undefined,
			),
			["B", "A"],
		);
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
			if (settings === undefined) throw new Error("Configure not granted");
			await settings.save({ definition }, ctx);
		}),
	);
	await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		assert.deepEqual(
			(await settings.list({}, ctx))[0]?.definition.actions.map((action) =>
				action.kind === "prompt" ? action.prompt : undefined,
			),
			["B", "A"],
		);
		await settings.remove({ schedule }, ctx);
		assert.deepEqual(await settings.list({}, ctx), []);
	});
});

it("runs a saved one-shot workflow in prompt order without a browser", async (test) => {
	await sessionsAnswer(["First answer", "Second answer"]);
	const session = await newSession("Timed workflow");
	const definition: WorkflowDefinition = {
		name: "A due workflow",
		trigger: { kind: "delay", minutes: 1 },
		actions: [
			{ kind: "prompt", prompt: "First prompt" },
			{ kind: "prompt", prompt: "Second prompt" },
		],
	};
	const schedule = await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		return (await settings.save({ definition }, ctx)).schedule;
	});
	const now = Date.now.bind(Date);
	test.mock.method(Date, "now", () => now() + 61_000);
	await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		await settings.enable({ schedule, enabled: true }, ctx);
	});
	const [first, second] = await pluginInputs(session, 2);
	assert.match(JSON.stringify(first?.model), /First prompt/);
	assert.match(JSON.stringify(second?.model), /Second prompt/);
	const [row] = await overview((rows) => rows[0]?.runs === 1, "the workflow's outcome");
	assert.equal(row?.nextAt, 0);
	assert.equal(row?.lastError, "");
});

it("skips archived and removes deleted sessions when their workflows become due", async (test) => {
	const archived = await newSession("Archived target");
	const removed = await newSession("Removed target");
	const wake = await newSession("Timer wake");
	const definition: WorkflowDefinition = {
		name: "Should not send",
		trigger: { kind: "delay", minutes: 1 },
		actions: [{ kind: "prompt", prompt: "Unexpected prompt" }],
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
		const wakeSchedule = await make(wake, false);
		const move = withTicks(await ctx.get(Workspace, { workspace: pi }), "move")!;
		await move.archiveWorkspace({ workspace: archived as unknown as WorkspaceId, archived: true }, ctx);
		await move.removeWorkspace({ workspace: removed as unknown as WorkspaceId }, ctx);
		return { archivedSchedule, removedSchedule, wakeSchedule };
	});
	const now = Date.now.bind(Date);
	test.mock.method(Date, "now", () => now() + 61_000);
	await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session: wake }), "configure")!;
		await settings.enable({ schedule: scheduled.wakeSchedule, enabled: true }, ctx);
	});
	const rows = await overview(
		(items) =>
			items.some((row) => row.schedule === scheduled.archivedSchedule && row.lastError === "Session archived") &&
			!items.some((row) => row.schedule === scheduled.removedSchedule),
		"archived skip and deleted schedule removal",
	);
	assert.equal(rows.find((row) => row.schedule === scheduled.archivedSchedule)?.nextAt, 0);
});

it("gated: recovers a sent prompt, keeps the original target and action snapshot", async (test) => {
	await sessionsAnswer(["First answer", "Second answer"]);
	const session = await newSession("Pinned workflow");
	const original = await t.host.root(async (ctx) => (await ctx.get(PromptWorker, { session })).main({}, ctx), context);
	assert.ok(original);
	await t.host.root(async (ctx) => (await ctx.get(Gate, { session })).blockAfterAnswer({}, ctx), context);
	const definition: WorkflowDefinition = {
		name: "Pinned workflow",
		trigger: { kind: "delay", minutes: 1 },
		actions: [
			{ kind: "prompt", prompt: "Original first" },
			{ kind: "prompt", prompt: "Original second" },
		],
	};
	const schedule = await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		return (await settings.save({ definition }, ctx)).schedule;
	});
	const now = Date.now.bind(Date);
	test.mock.method(Date, "now", () => now() + 61_000);
	await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		await settings.enable({ schedule, enabled: true }, ctx);
	});
	await entriesOf(
		session,
		(entries) => JSON.stringify(entries).includes("First answer"),
		"first answer with after-run work still held",
	);
	const other = await t.host.root(async (ctx) => {
		const gate = await ctx.get(Gate, { session });
		await gate.wait({}, within("first prompt after-run work held", ctx));
		await new Promise((resolve) => setTimeout(resolve, 600));
		assert.equal(await gate.pendingInputs({}, ctx), 0);
		assert.equal((await (await ctx.get(PromptWorker, { session })).idle({}, ctx)).busy, true);
		return gate.createConversation({}, ctx);
	}, context);
	await as(owner, async (ctx) => {
		const things = await ctx.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
		const [row] = (await until(things.list, (list) => list.rows.length > 0, ctx)).rows;
		const agent = await ctx.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, row!)! });
		await withTicks(agent, "configure")!.setMain({ conversation: other }, ctx);
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		await settings.save(
			{ schedule, definition: { ...definition, actions: [{ kind: "prompt", prompt: "Edited prompt" }] } },
			ctx,
		);
	});
	t = await t.restart(context);
	await t.host.root(async (ctx) => (await ctx.get(Gate, { session })).unblock({}, ctx), context);
	const [row] = await overview((rows) => rows[0]?.outcome === "success", "original occurrence completed");
	assert.equal(row?.runs, 1);
	const inputs = await as(owner, async (ctx) => {
		const feed = await ctx.get(AgentConversation, { session, conversation: original });
		const view = await until(withTicks(feed, "read")!.view, (value) => value !== null, ctx);
		return (view as ConversationView).entries.filter((entry) => inputAuthor(entry)?.kind === "plugin");
	});
	assert.equal(inputs.length, 2);
	assert.match(JSON.stringify(inputs[0]), /Original first/);
	assert.match(JSON.stringify(inputs[1]), /Original second/);
	assert.doesNotMatch(JSON.stringify(inputs), /Edited prompt/);
});

for (const mode of ["failed", "stopped", "unconfirmed"] as const) {
	it(`gated: ends the occurrence after a ${mode} first prompt without advancing or auditing into chat`, async (test) => {
		if (mode !== "failed") await sessionsAnswer(["First answer", "Unexpected second answer"]);
		const session = await newSession(`${mode} workflow`);
		const main = await t.host.root(async (ctx) => (await ctx.get(PromptWorker, { session })).main({}, ctx), context);
		assert.ok(main);
		const definition: WorkflowDefinition = {
			name: mode,
			trigger: { kind: "delay", minutes: 1 },
			actions: [
				{ kind: "prompt", prompt: "First prompt" },
				{ kind: "prompt", prompt: "Do not send" },
			],
		};
		const schedule = await as(owner, async (ctx) => {
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			return (await settings.save({ definition }, ctx)).schedule;
		});
		const now = Date.now.bind(Date);
		test.mock.method(Date, "now", () => now() + 61_000);
		await as(owner, async (ctx) => {
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			await settings.enable({ schedule, enabled: true }, ctx);
		});
		if (mode !== "failed") {
			const workerPid = await t.host.root(async (ctx) => {
				const gate = await ctx.get(Gate, { session });
				await gate.wait({}, within("first prompt admitted", ctx));
				if (mode === "stopped") {
					await (await ctx.get(SessionControl, { session })).stop({ conversation: main }, ctx);
				} else {
					await gate.omitMarker({ conversation: main }, ctx);
				}
				return gate.pid({}, ctx);
			}, context);
			if (mode === "unconfirmed") {
				assert.notEqual(workerPid, process.pid);
				process.kill(workerPid, "SIGKILL");
				t = await t.restart(context);
				await t.host.root(async (ctx) => {
					const gate = await ctx.get(Gate, { session });
					assert.notEqual(await gate.pid({}, ctx), workerPid);
					await gate.unblock({}, ctx);
				}, context);
			}
		}
		const expected = mode === "unconfirmed" ? "unknown" : "failed";
		const [row] = await overview((rows) => rows[0]?.outcome === expected, "the workflow's terminal outcome");
		assert.equal(row?.runs, 1);
		await as(owner, async (ctx) => {
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			const [saved] = await settings.list({}, ctx);
			assert.equal(saved?.outcome, expected);
			assert.equal(saved?.inFlight, false);
		});
		const entries = await entriesOf(session, (all) => all.length > 0, "first input recorded");
		assert.equal(entries.filter((entry) => inputAuthor(entry)?.kind === "plugin").length, 1);
		assert.doesNotMatch(JSON.stringify(entries), /Do not send|Unexpected second/);
	});
}

it("gated: recurring idle waits a fresh full interval after settlement and restart", async (test) => {
	await sessionsAnswer(["Recurring answer", "A brief independent answer", "Recurring answer"]);
	const session = await newSession("Recurring idle");
	const definition: WorkflowDefinition = {
		name: "Recurring idle",
		trigger: { kind: "idle", minutes: 1 },
		actions: [{ kind: "prompt", prompt: "Idle prompt" }],
	};
	const schedule = await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		const { schedule } = await settings.save({ definition }, ctx);
		await settings.enable({ schedule, enabled: true }, ctx);
		return schedule;
	});
	const wall = Date.now.bind(Date);
	let offset = 0;
	test.mock.method(Date, "now", () => wall() + offset);
	const check = () =>
		as(owner, async (ctx) => {
			const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
			await settings.save({ schedule, definition }, ctx);
		});
	const advance = async (ms: number) => {
		offset += ms;
		await t.host.root(async (ctx) => (await ctx.get(Gate, { session })).advanceIdleClock({ ms }, ctx), context);
		await check();
	};
	const waiting = (runs: number) =>
		overview(
			(rows) => rows[0]?.runs === runs && !rows[0].inFlight && rows[0].nextAt > Date.now(),
			`idle check after ${runs} occurrences`,
		);
	await waiting(0);
	await advance(61_000);
	await t.host.root(async (ctx) => {
		const gate = await ctx.get(Gate, { session });
		await gate.wait({}, within("first idle occurrence admitted", ctx));
	}, context);
	// The worker is still running the prompt; another interval cannot overlap it.
	await advance(120_000);
	await t.host.root(async (ctx) => (await ctx.get(Gate, { session })).unblock({}, ctx), context);
	await waiting(1);
	await advance(30_000);
	await waiting(1);
	await say(session, "Brief independent activity");
	await entriesOf(
		session,
		(entries) => JSON.stringify(entries).includes("A brief independent answer"),
		"brief intervening run completed",
	);
	await advance(31_000);
	await waiting(1);
	await advance(31_000);
	await waiting(2);
	t = await t.restart(context);
	offset += 300_000;
	await check();
	await waiting(2);
	await t.host.root(async (ctx) => (await ctx.get(Gate, { session })).unblock({}, ctx), context);
	await advance(61_000);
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

it("runs one overdue cron prompt and advances to a future slot", async (test) => {
	await sessionsAnswer(["Cron answer"]);
	const session = await newSession("Calendar workflow");
	const schedule = await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		return (
			await settings.save(
				{
					definition: {
						name: "Calendar workflow",
						trigger: { kind: "cron", expression: "* * * * *", timeZone: "Europe/Vienna" },
						actions: [{ kind: "prompt", prompt: "Check the calendar" }],
					},
				},
				ctx,
			)
		).schedule;
	});
	const fixed = Date.now() + 325_000;
	test.mock.method(Date, "now", () => fixed);
	await as(owner, async (ctx) => {
		const settings = withTicks(await ctx.get(WorkflowSettings, { session }), "configure")!;
		await settings.enable({ schedule, enabled: true }, ctx);
	});
	const [input] = await pluginInputs(session, 1);
	assert.match(JSON.stringify(input?.model), /Check the calendar/);
	const [row] = await overview((rows) => rows[0]?.outcome === "success", "the cron catch-up occurrence");
	assert.equal(row?.runs, 1);
	assert.ok(row!.nextAt > fixed);
});

it("commands: discovers another plugin's adapter and admits only the server", async () => {
	await sessionsAnswer([]);
	const session = await newSession("Command registry");
	await t.host.root(
		async (ctx) => {
			const conversation = (await (await ctx.get(PromptWorker, { session })).main({}, ctx))!;
			const worker = await ctx.get(CommandWorker, { session });
			const id = "henn1001.workflow-test-commands.check";
			const command = { id, version: 1, argument: "apply" };
			assert.ok((await worker.list({}, ctx)).some((item) => item.id === id && item.version === 1));
			assert.equal(await worker.validate(command, ctx), true);
			assert.equal(await worker.validate({ ...command, argument: "wrong" }, ctx), false);
			assert.equal(
				await worker.dispatch({ conversation, command: { ...command, argument: "wrong" } }, ctx),
				"failed",
			);
			assert.equal(await worker.dispatch({ conversation, command: { ...command, version: 2 } }, ctx), "unavailable");
			const receipt = { kind: "command", id, version: 1, reference: 42 } as const;
			assert.deepEqual(await worker.dispatch({ conversation, command }, ctx), receipt);
			assert.equal(await worker.reconcile({ conversation, receipt }, ctx), "applied");
			assert.equal(await worker.reconcile({ conversation, receipt: { ...receipt, reference: 43 } }, ctx), "unknown");
			const direct = async (call: Ctx<PiRoamPrincipal>) => {
				const worker = await call.get(CommandWorker, { session });
				await worker.dispatch({ conversation, command }, call);
			};
			await assert.rejects(as(owner, direct), /server only|denied|worker reaches no other session/);
			await assert.rejects(
				t.host.root(direct, ctx, { principal: { kind: "worker", session } }),
				/server only|denied|worker reaches no other session/,
			);
		},
		within("command registry and admission", context),
	);
});

it("reconciles an empty compaction and a real summary", async () => {
	await sessionsAnswer(["First answer", "Second answer", "The compacted summary"]);
	const session = await newSession("Scheduled compaction");
	const compact = () =>
		t.host.root(
			async (ctx) => {
				const conversation = (await (await ctx.get(PromptWorker, { session })).main({}, ctx))!;
				const worker = await ctx.get(CommandWorker, { session });
				const receipt = await worker.dispatch(
					{
						conversation,
						command: {
							id: "henn1001.session-automation.compact",
							version: 1,
							argument: "Keep the first answer",
						},
					},
					ctx,
				);
				assert.equal(typeof receipt, "object");
				if (typeof receipt !== "object") throw new Error(receipt);
				for (;;) {
					const result = await worker.reconcile({ conversation, receipt }, ctx);
					if (result !== "pending") return result;
					await new Promise((resolve) => setTimeout(resolve, 50));
				}
			},
			within("compaction outcome", context),
		);
	assert.equal(await compact(), "noop");
	await say(session, "First question");
	await entriesOf(session, (entries) => entries.at(-1)?.kind === "pi.assistant", "first answer");
	await say(session, "context ".repeat(25_000));
	await entriesOf(
		session,
		(entries) => entries.filter(({ kind }) => kind === "pi.assistant").length >= 2,
		"second answer",
	);
	assert.equal(await compact(), "applied");
});
