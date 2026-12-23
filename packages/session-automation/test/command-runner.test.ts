import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT, type Ctx, type PiRoamPrincipal, type SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { CommandWorker } from "../command-contract.ts";
import { type Occurrence, PromptWorker } from "../workflow.ts";
import { type RunJournal, runWorkflow } from "../workflow-runner.ts";

it("waits for the saved command receipt after restart, and never redispatches an unknown operation", async () => {
	const session = "session" as SessionId;
	const pinned = "1" as ConversationKey;
	const command = { id: "fixture.command", version: 1 };
	const receipt = { kind: "command", ...command, reference: 42 } as const;
	const events: string[] = [];
	const controller = new AbortController();
	const before = { abortSignal: controller.signal } as Ctx<PiRoamPrincipal>;
	const claimed: Occurrence = {
		id: "occurrence",
		name: "Example",
		conversation: pinned,
		slot: 1,
		index: 0,
		state: "claimed",
		actions: [
			{ kind: "prompt", prompt: "first" },
			{ kind: "command", command },
			{ kind: "prompt", prompt: "last" },
		],
	};
	let current = claimed;
	const root = {
		get: async (service: unknown) => {
			if (service === Things) return { archivedOf: async () => [{ archived: false }] };
			if (service === PromptWorker)
				return {
					main: async () => {
						throw new Error("must not repin on restart");
					},
					send: async ({ prompt, conversation }: { prompt: string; conversation: unknown }) => {
						assert.equal(conversation, pinned);
						events.push(prompt);
						return 1;
					},
					result: async () => "success",
				};
			assert.equal(service, CommandWorker);
			return {
				dispatch: async () => {
					events.push("dispatch");
					return receipt;
				},
				reconcile: async (input: unknown, ctx: unknown) => {
					assert.deepEqual(input, { conversation: pinned, receipt });
					if (ctx === before) {
						controller.abort();
						return "pending";
					}
					events.push("applied");
					return "applied";
				},
			};
		},
	};
	const runtime = {
		host: {
			root: async (fn: (ctx: unknown) => unknown, ctx: unknown) =>
				fn(Object.assign(ctx === before ? ctx : {}, root)),
		},
	} as unknown as ServerRuntime;
	const journal: RunJournal = {
		ready: async () => true,
		claim: async () => current,
		write: async (_prior, next) => {
			current = next;
			return true;
		},
		settle: async (outcome) => {
			events.push(outcome);
		},
	};
	await runWorkflow(session, pinned, runtime, journal, before);
	assert.deepEqual(events, ["first", "dispatch"]);
	assert.equal(current.state, "sent");
	assert.deepEqual(current.receipt, receipt);
	await runWorkflow(session, pinned, runtime, journal, BACKGROUND_CONTEXT as Ctx<PiRoamPrincipal>);
	assert.deepEqual(events, ["first", "dispatch", "applied", "last", "success"]);
	current = { ...claimed, index: 1, state: "dispatching" };
	await runWorkflow(session, pinned, runtime, journal, BACKGROUND_CONTEXT as Ctx<PiRoamPrincipal>);
	assert.deepEqual(events, ["first", "dispatch", "applied", "last", "success", "unknown"]);
});
