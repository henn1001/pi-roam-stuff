import type { Ctx, PiRoamPrincipal, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { CommandWorker } from "./command-contract.ts";
import { type IdleEvidence, type Occurrence, PromptWorker, type WorkflowOutcome } from "./workflow.ts";

export type RunJournal = {
	ready(evidence: () => Promise<IdleEvidence>): Promise<boolean>;
	/** Atomically claim this slot and persist dispatch intent before calling the worker. */
	claim(conversation: Occurrence["conversation"]): Promise<Occurrence | undefined>;
	settle(outcome: WorkflowOutcome, message: string, remove?: boolean): Promise<void>;
};

export async function runWorkflow(
	session: SessionId,
	interrupted: Occurrence | undefined,
	runtime: ServerRuntime,
	journal: RunJournal,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	if (interrupted !== undefined)
		return journal.settle("unknown", "Dispatch was interrupted before admission was recorded");

	const call = <T>(fn: (root: Ctx<PiRoamPrincipal>) => Promise<T>) => runtime.host.root(fn, ctx);
	let occurrence: Occurrence | undefined;
	try {
		const workspace = session as unknown as WorkspaceId;
		const [state] = await call(async (root) =>
			(await root.get(Things, {})).archivedOf({ workspaces: [workspace] }, root),
		);
		if (state === undefined) return journal.settle("skip", "Session removed", true);
		if (state.archived) return journal.settle("skip", "Session archived");
		if (
			!(await journal.ready(() => call(async (root) => (await root.get(PromptWorker, { session })).idle({}, root))))
		)
			return;
		const main = await call(async (root) => (await root.get(PromptWorker, { session })).main({}, root));
		if (main === null) return journal.settle("skip", "Session has no available main conversation");
		occurrence = await journal.claim(main);
		if (occurrence === undefined) return;
		const { action, conversation, id, name } = occurrence;
		const result =
			action.kind === "command"
				? await call(async (root) =>
						(await root.get(CommandWorker, { session })).dispatch(
							{ conversation, command: action.command },
							root,
						),
					)
				: await call(async (root) =>
						(await root.get(PromptWorker, { session })).send(
							{ conversation, prompt: action.prompt, request: id, name: `Workflow: ${name}` },
							root,
						),
					);
		return journal.settle(result.outcome, result.outcome === "accepted" ? "" : result.reason);
	} catch (error) {
		if (ctx.abortSignal?.aborted) return;
		await journal.settle(
			occurrence === undefined ? "failed" : "unknown",
			error instanceof Error ? error.message : String(error),
		);
	}
}
