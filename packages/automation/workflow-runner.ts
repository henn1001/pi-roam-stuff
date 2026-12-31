import {
	type Ctx,
	isChordError,
	type PiRoamPrincipal,
	type SessionId,
	type WorkspaceId,
	withAbortSignal,
} from "@earendil-works/pi-roam/v1";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { type IdleEvidence, type Occurrence, PromptWorker, type WorkflowOutcome } from "./workflow.ts";

export type RunJournal = {
	ready(evidence: () => Promise<IdleEvidence>): Promise<boolean>;
	claim(conversation: Occurrence["conversation"]): Promise<Occurrence | undefined>;
	/** Gate and persist dispatch intent. False means the journal settled or deferred the attempt. */
	dispatch(): Promise<boolean>;
	settle(outcome: WorkflowOutcome, message: string, remove?: boolean): Promise<void>;
	defer(): Promise<void>;
};

export async function runWorkflow(
	session: SessionId,
	runtime: ServerRuntime,
	journal: RunJournal,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	let claimed = false;
	try {
		await runtime.host.root(async (root) => {
			const things = await root.get(Things, {});
			const state = async () =>
				(await things.archivedOf({ workspaces: [session as unknown as WorkspaceId] }, root))[0];
			const initial = await state();
			if (!initial) return journal.settle("skip", "Session removed", true);
			if (initial.archived) return journal.settle("skip", "Session archived");
			const worker = await root.get(PromptWorker, { session });
			const probe = withAbortSignal(AbortSignal.timeout(5_000), root);
			if (!(await journal.ready(() => worker.idle({}, probe)))) return;
			const location = await worker.location({}, withAbortSignal(AbortSignal.timeout(5_000), root));
			const conversation = await worker.main({}, withAbortSignal(AbortSignal.timeout(5_000), root));
			if (conversation === null) return journal.settle("skip", "Session has no available main conversation");
			const occurrence = await journal.claim(conversation);
			if (!occurrence || occurrence.action.kind !== "prompt") return;
			claimed = true;
			if (!(await journal.dispatch())) return;
			const current = await state();
			if (!current) return journal.settle("skip", "Session removed", true);
			if (current.archived) return journal.settle("skip", "Session archived");
			const result = await worker.send(
				{
					conversation: occurrence.conversation,
					location,
					prompt: occurrence.action.prompt,
					request: occurrence.id,
					name: occurrence.name,
				},
				withAbortSignal(AbortSignal.timeout(15_000), root),
			);
			await journal.settle(result.outcome, result.outcome === "accepted" ? "" : result.reason);
		}, ctx);
	} catch (error) {
		if (ctx.abortSignal?.aborted) return;
		if (isChordError(error, "forbidden")) return journal.settle("failed", "Delivery permission refused");
		if (claimed) await journal.settle("unknown", "Admission or precheck could not be confirmed");
		else await journal.defer();
	}
}
