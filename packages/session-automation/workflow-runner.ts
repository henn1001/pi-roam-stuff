import { setTimeout as delay } from "node:timers/promises";
import type { Ctx, PiRoamPrincipal, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { type Occurrence, PromptWorker, type WorkflowOutcome } from "./workflow.ts";

/** Persist every state transition before the runner performs its next external action. */
export type RunJournal = {
	ready(evidence: () => Promise<{ busy: boolean; idleFor: number }>): Promise<boolean>;
	claim(conversation: Occurrence["conversation"]): Promise<Occurrence | undefined>;
	write(prior: Occurrence, next: Occurrence): Promise<boolean>;
	settle(outcome: WorkflowOutcome, message: string, remove?: boolean): Promise<void>;
};

export async function runWorkflow(
	session: SessionId,
	runtime: ServerRuntime,
	journal: RunJournal,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	const call = <T>(fn: (root: Ctx<PiRoamPrincipal>) => Promise<T>) => runtime.host.root(fn, ctx);
	const workspace = session as unknown as WorkspaceId;
	const availability = () =>
		call(async (root) => {
			const [state] = await (await root.get(Things, {})).archivedOf({ workspaces: [workspace] }, root);
			return state === undefined ? "removed" : state.archived ? "archived" : "available";
		});
	try {
		const available = await availability();
		if (available !== "available") return journal.settle("skip", `Session ${available}`, available === "removed");
		if (
			!(await journal.ready(() => call(async (root) => (await root.get(PromptWorker, { session })).idle({}, root))))
		)
			return;
		const main = await call(async (root) => (await root.get(PromptWorker, { session })).main({}, root));
		if (main === null) return journal.settle("skip", "Session has no available main conversation");
		const initial = await journal.claim(main);
		if (initial === undefined) return;
		let occurrence: Occurrence = initial;
		while (occurrence.index < occurrence.actions.length) {
			const { conversation, index } = occurrence;
			const request = `${occurrence.id}:${index}`;
			if (occurrence.state === "dispatching")
				return journal.settle("unknown", "Dispatch was interrupted before its receipt was saved");
			if (occurrence.state === "claimed") {
				const access = await availability();
				if (access !== "available") return journal.settle("skip", `Session ${access}`, access === "removed");
				const dispatching = { ...occurrence, state: "dispatching" } as const;
				if (!(await journal.write(occurrence, dispatching))) return;
				occurrence = dispatching;
				const { prompt } = occurrence.actions[index]!;
				const name = `Workflow: ${occurrence.name}`;
				const receipt = await call(async (root) =>
					(await root.get(PromptWorker, { session })).send({ conversation, prompt, request, name }, root),
				);
				const sent = { ...occurrence, state: "sent", receipt } as const;
				if (!(await journal.write(occurrence, sent))) return;
				occurrence = sent;
			}
			const receipt = occurrence.receipt;
			if (receipt === undefined) return journal.settle("unknown", "Missing receipt for the sent prompt");
			let unknownSince: number | undefined;
			for (;;) {
				const access = await availability();
				if (access !== "available") return journal.settle("skip", `Session ${access}`, access === "removed");
				const result = await call(async (root) =>
					(await root.get(PromptWorker, { session })).result({ conversation, request, receipt }, root),
				);
				if (result === "success") break;
				if (result === "failed") return journal.settle("failed", `Prompt ${index + 1} did not finish cleanly`);
				// Run-end hooks commit after the ending transaction; give the marker a chance to arrive.
				unknownSince = result === "unknown" ? (unknownSince ?? Date.now()) : undefined;
				if (unknownSince !== undefined && Date.now() - unknownSince >= 2_000)
					return journal.settle("unknown", `Could not confirm the end of prompt ${index + 1}`);
				await delay(400, undefined, { signal: ctx.abortSignal });
			}
			const next = { ...occurrence, index: index + 1, state: "claimed", receipt: undefined } as const;
			if (!(await journal.write(occurrence, next))) return;
			occurrence = next;
		}
		await journal.settle("success", "");
	} catch (error) {
		if (ctx.abortSignal?.aborted) return;
		await journal.settle("unknown", error instanceof Error ? error.message : String(error));
	}
}
