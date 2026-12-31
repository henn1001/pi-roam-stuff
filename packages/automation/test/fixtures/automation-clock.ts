import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MockTracker } from "node:test";

/** Mark the timer callback in a disposable copy before Pi loads the plugin. */
export async function nameAutomationTick(copy: string) {
	// Pi minifies the bundle. Give only the copied scheduler callback a stable name for the clock below.
	const store = join(copy, "store.ts");
	const source = await readFile(store, "utf8");
	const call = "setTimeout(tickAutomation,";
	assert.ok(source.includes(call));
	await writeFile(
		store,
		source.replace(call, 'setTimeout(Object.defineProperty(tickAutomation, "name", { value: "tickAutomation" }),'),
	);
}

/** Control wall time and only the named Automation timeout. Advancing across missed ticks runs one callback. */
export function automationClock(mock: MockTracker, initial = Math.floor(Date.now() / 60_000) * 60_000 + 5_000) {
	let now = initial;
	let tick: { at: number; run: () => Promise<void> } | undefined;

	async function advanceTo(at: number) {
		assert.ok(at >= now);
		now = at;
		if (tick && tick.at <= now) {
			const { run } = tick;
			tick = undefined;
			await run();
		}
	}

	async function nextTick() {
		assert.ok(tick, "expected an armed Automation tick");
		await advanceTo(tick.at);
	}
	const set = globalThis.setTimeout;
	const clear = globalThis.clearTimeout;
	// Leave Pi and the idle observer's own timers on the real clock.
	mock.method(Date, "now", () => now);
	mock.method(globalThis, "setTimeout", (run: () => Promise<void>, delay: number, ...args: unknown[]) => {
		if (run.name !== "tickAutomation") return set(run, delay, ...args);
		assert.equal(tick, undefined, "Automation uses one shared timer");
		tick = { at: now + delay, run };
		return tick;
	});
	mock.method(globalThis, "clearTimeout", (handle: Parameters<typeof clear>[0]) => {
		if (handle === tick) tick = undefined;
		else clear(handle);
	});
	return {
		get now() {
			return now;
		},
		// Set wall time without executing timers (for checks such as read-time retention).
		set now(at: number) {
			now = at;
		},
		get armedAt() {
			return tick?.at;
		},
		advanceTo,
		nextTick,
	};
}
