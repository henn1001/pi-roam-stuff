import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { ScheduleRow } from "./own.ts";
import { everyText, ONCE } from "./slots.ts";

export type RunKind = { kind: "slot"; due: EpochMs } | { kind: "now"; at: EpochMs };

/** What a run asks the agent (English: prompts are never translated). */
export function taskText(row: ScheduleRow): string {
	const previous = row.lastAt === 0 ? "none" : new Date(row.lastAt).toISOString();
	const kind = row.every === ONCE ? "one-off task" : `every ${everyText(row.every)}; run ${row.runs + 1}`;
	return (
		`Scheduled task "${row.name}" (schedule ${row.schedule}, ${kind}, previous run ${previous}). Do the task ` +
		"below now; your final answer is this run's report. If there is nothing worth reporting, answer with exactly " +
		"NO_REPLY.\n\n" +
		row.prompt
	);
}
