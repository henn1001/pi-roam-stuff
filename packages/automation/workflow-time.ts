import { nextCron, parseCron } from "./cron.ts";
import { NO_RUN, nextSlot } from "./slots.ts";
import type { WorkflowTrigger } from "./workflow.ts";

/** The current whole wall-clock minute, independent of timer callback latency. */
export function minuteBoundary(at: number): number {
	return Math.floor(at / 60_000) * 60_000;
}

/** Resolve a definition's initial deadline at save time. Idle deadlines come from worker observations. */
export function firstWorkflowSlot(trigger: WorkflowTrigger, now: number): number {
	switch (trigger.kind) {
		case "delay":
		case "interval":
			return now + trigger.minutes * 60_000;
		case "cron":
			return nextCron(parseCron(trigger.expression, trigger.timeZone), now);
		case "idle":
			return NO_RUN;
	}
}

/** After a completed or skipped occurrence, never replay the intervening timed slots. */
export function followingWorkflowSlot(trigger: WorkflowTrigger, slot: number, now: number): number {
	switch (trigger.kind) {
		case "interval":
			return nextSlot(slot, trigger.minutes, now);
		case "cron":
			return nextCron(parseCron(trigger.expression, trigger.timeZone), Math.max(slot, now));
		case "delay":
		case "idle":
			return NO_RUN;
	}
}

/** An observer gap resets `idleFor`; a settlement resets the other side of the bound, even with no tracked work. */
export function idleRemaining(intervalMs: number, idleFor: number, elapsedSinceSettlementOrEnable: number): number {
	return Math.max(0, intervalMs - Math.max(0, Math.min(idleFor, elapsedSinceSettlementOrEnable)));
}
