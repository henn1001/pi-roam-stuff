import assert from "node:assert/strict";
import { it } from "node:test";
import { nextCron, parseCron } from "../cron.ts";
import { firstWorkflowSlot, followingWorkflowSlot, idleRemaining } from "../workflow-time.ts";

it("skips a daylight-saving gap and takes only the earlier instant of a fold", () => {
	const zone = "America/New_York";
	const gap = parseCron("30 2 * * *", zone);
	assert.equal(nextCron(gap, Date.parse("2026-03-08T00:00:00Z")), Date.parse("2026-03-09T06:30:00Z"));
	const fold = parseCron("30 1 * * *", zone);
	const earlier = Date.parse("2026-11-01T05:30:00Z");
	assert.equal(nextCron(fold, Date.parse("2026-11-01T00:00:00Z")), earlier);
	assert.equal(nextCron(fold, earlier), Date.parse("2026-11-02T06:30:00Z"));
	assert.equal(nextCron(fold, Date.parse("2026-11-01T06:20:00Z")), Date.parse("2026-11-02T06:30:00Z"));
});

it("finds the next future calendar slot rather than replaying missed slots", () => {
	const weekdays = parseCron("15,45 8-10/2 * * 1-5", "Europe/Vienna");
	assert.equal(nextCron(weekdays, Date.parse("2026-12-27T17:00:00Z")), Date.parse("2026-12-28T07:15:00Z"));
	assert.throws(() => parseCron("* * * * *", "Not/AZone"));
	assert.throws(() => parseCron("61 * * * *", "UTC"));
});

it("stores a delay as an absolute slot and computes at most one catch-up", () => {
	const saved = Date.parse("2026-03-08T00:00:00Z");
	const later = saved + 4 * 3_600_000;
	const delay = { kind: "delay", minutes: 10 } as const;
	const interval = { kind: "interval", minutes: 60 } as const;
	assert.equal(firstWorkflowSlot(delay, saved), saved + 600_000);
	assert.equal(followingWorkflowSlot(delay, saved + 600_000, later), 0);
	assert.equal(followingWorkflowSlot(interval, saved + 3_600_000, later), later + 3_600_000);
	const cron = { kind: "cron", expression: "0 * * * *", timeZone: "UTC" } as const;
	assert.equal(followingWorkflowSlot(cron, saved + 3_600_000, later), later + 3_600_000);
});

it("waits from settlement even through continuous idle, and from observation after a gap", () => {
	assert.equal(idleRemaining(60_000, 240_000, 0), 60_000);
	assert.equal(idleRemaining(60_000, 240_000, 59_000), 1_000);
	assert.equal(idleRemaining(60_000, 240_000, 61_000), 0);
	assert.equal(idleRemaining(60_000, 0, 240_000), 60_000);
});
