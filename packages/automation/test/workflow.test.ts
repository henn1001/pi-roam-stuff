import assert from "node:assert/strict";
import { it } from "node:test";
import { checkValue } from "@earendil-works/pi-roam/v1";
import { WorkflowDefinition } from "../workflow.ts";

it("requires exactly one supported action", () => {
	const trigger = { kind: "idle", minutes: 30 };
	const action = { kind: "prompt", prompt: "A prompt" };
	const definition = { name: "Idle check", trigger, action };
	assert.equal(checkValue(WorkflowDefinition, definition), undefined);
	assert.notEqual(
		checkValue(WorkflowDefinition, { name: definition.name, trigger, actions: [action, action] }),
		undefined,
	);
	assert.notEqual(checkValue(WorkflowDefinition, { ...definition, actions: [action, action] }), undefined);
	for (const invalid of [{ kind: "reset" }, { kind: "command", id: "command" }, { kind: "prompt", prompt: "" }]) {
		assert.notEqual(checkValue(WorkflowDefinition, { ...definition, action: invalid }), undefined);
	}
});

it("accepts positive grace, not Off", () => {
	const definition = {
		name: "Minute check",
		trigger: { kind: "delay", minutes: 1 },
		action: { kind: "prompt", prompt: "A prompt" },
	};
	assert.notEqual(checkValue(WorkflowDefinition, { ...definition, graceMinutes: 0 }), undefined);
	assert.equal(checkValue(WorkflowDefinition, { ...definition, graceMinutes: 1 }), undefined);
});
