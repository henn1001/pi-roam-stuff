import { setTimeout as delay } from "node:timers/promises";
import type { Ctx, PiRoamPrincipal, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { CommandWorker } from "./command-contract.ts";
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
	pinned: Occurrence["conversation"] | undefined,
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
		const main = pinned ?? (await call(async (root) => (await root.get(PromptWorker, { session })).main({}, root)));
		if (main === null) return journal.settle("skip", "Session has no available main conversation");
		const initial = await journal.claim(main);
		if (initial === undefined) return;
		let occurrence: Occurrence = initial;
		while (occurrence.index < occurrence.actions.length) {
			const { conversation, index } = occurrence;
			const action = occurrence.actions[index]!;
			const request = `${occurrence.id}:${index}`;
			if (occurrence.state === "dispatching")
				return journal.settle("unknown", "Dispatch was interrupted before its receipt was saved");
			if (occurrence.state === "claimed") {
				const access = await availability();
				if (access !== "available") return journal.settle("skip", `Session ${access}`, access === "removed");
				const dispatching = { ...occurrence, state: "dispatching" } as const;
				if (!(await journal.write(occurrence, dispatching))) return;
				occurrence = dispatching;
				const receipt =
					action.kind === "command"
						? await call(async (root) =>
								(await root.get(CommandWorker, { session })).dispatch(
									{ conversation, command: action.command },
									root,
								),
							)
						: await call(async (root) =>
								(await root.get(PromptWorker, { session })).send(
									{ conversation, prompt: action.prompt, request, name: `Workflow: ${occurrence.name}` },
									root,
								),
							);
				if (typeof receipt === "string")
					return journal.settle(
						receipt === "unavailable" ? "failed" : receipt,
						`Command ${index + 1}: ${receipt}`,
					);
				const sent = { ...occurrence, state: "sent", receipt } as const;
				if (!(await journal.write(occurrence, sent))) return;
				occurrence = sent;
			}
			const receipt = occurrence.receipt;
			if (action.kind === "command") {
				if (
					typeof receipt !== "object" ||
					receipt.id !== action.command.id ||
					receipt.version !== action.command.version
				)
					return journal.settle("unknown", `Missing or mismatched receipt for command ${index + 1}`);
				for (;;) {
					const access = await availability();
					if (access !== "available") return journal.settle("skip", `Session ${access}`, access === "removed");
					const result = await call(async (root) =>
						(await root.get(CommandWorker, { session })).reconcile({ conversation, receipt }, root),
					);
					if (result === "applied" || result === "noop") break;
					if (result !== "pending")
						return journal.settle(
							result === "unavailable" ? "unknown" : result,
							`Command ${index + 1}: ${result}`,
						);
					await delay(400, undefined, { signal: ctx.abortSignal });
				}
			} else {
				if (typeof receipt !== "number") return journal.settle("unknown", "Missing receipt for the sent prompt");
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
