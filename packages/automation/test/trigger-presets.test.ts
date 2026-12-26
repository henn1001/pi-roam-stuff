import assert from "node:assert/strict";
import { it } from "node:test";
import { triggerFields, workflowTrigger } from "../trigger-presets.ts";
import type { WorkflowTrigger } from "../workflow.ts";

it("stores convenience presets using the existing trigger schema", () => {
	const fields = {
		...triggerFields({ kind: "delay", minutes: 10 }),
		time: "07:45",
		day: "0",
		timeZone: "Europe/Vienna",
	};
	assert.deepEqual(workflowTrigger({ ...fields, kind: "hourly" }), { kind: "interval", minutes: 60 });
	for (const [kind, days] of [
		["daily", "*"],
		["weekdays", "1-5"],
		["weekly", "0"],
	] as const) {
		const trigger = workflowTrigger({ ...fields, kind });
		assert.deepEqual(trigger, { kind: "cron", expression: `45 7 * * ${days}`, timeZone: "Europe/Vienna" });
		assert.equal(triggerFields(trigger).kind, kind);
	}
});

it("leaves custom cron and unchanged preset triggers alone when editing other fields", () => {
	for (const expression of ["*/15 8-16 * * 1-5", "00 09 * * 7"]) {
		const trigger: WorkflowTrigger = { kind: "cron", expression, timeZone: "UTC" };
		const fields = triggerFields(trigger);
		assert.equal(fields.kind, expression.includes("/") ? "cron" : "weekly");
		assert.equal(workflowTrigger(fields, trigger), trigger);
	}
});
