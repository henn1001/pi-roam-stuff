import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT, type Ctx, type PiRoamPrincipal, type SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { CommandWorker } from "../command-contract.ts";
import { type Occurrence, PromptWorker } from "../workflow.ts";
import { type RunJournal, runWorkflow } from "../workflow-runner.ts";

it("recovers an interrupted dispatch without another worker call", async () => {
	const session = "session" as SessionId;
	const pinned = "1" as ConversationKey;
	const controller = new AbortController();
	const marker: Occurrence = {
		id: "occurrence",
		name: "Example",
		conversation: pinned,
		slot: 1,
		action: { kind: "command", command: { id: "fixture.command", version: 1 } },
	};
	let saved: Occurrence | undefined;
	let calls = 0;
	const outcomes: string[] = [];
	const runtime = {
		host: {
			root: async (fn: (ctx: unknown) => unknown) =>
				fn({
					get: async (service: unknown) => {
						assert.equal(controller.signal.aborted, false, "recovery cannot contact a worker");
						if (service === Things) return { archivedOf: async () => [{ archived: false }] };
						if (service === PromptWorker) return { main: async () => pinned };
						assert.equal(service, CommandWorker);
						return {
							dispatch: async () => {
								assert.deepEqual(saved, marker);
								calls++;
								controller.abort();
								throw new Error("admission reply lost");
							},
						};
					},
				}),
		},
	} as unknown as ServerRuntime;
	const journal: RunJournal = {
		ready: async () => true,
		claim: async (conversation) => {
			assert.equal(conversation, pinned);
			assert.equal(saved, undefined);
			saved = marker;
			return saved;
		},
		settle: async (outcome) => {
			outcomes.push(outcome);
			saved = undefined;
		},
	};
	await runWorkflow(session, undefined, runtime, journal, { abortSignal: controller.signal } as Ctx<PiRoamPrincipal>);
	assert.deepEqual(saved, marker);
	assert.deepEqual(outcomes, []);
	await runWorkflow(session, saved, runtime, journal, BACKGROUND_CONTEXT as Ctx<PiRoamPrincipal>);
	assert.equal(calls, 1);
	assert.equal(saved, undefined);
	assert.deepEqual(outcomes, ["unknown"]);
});
