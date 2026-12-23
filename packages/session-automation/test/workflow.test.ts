import assert from "node:assert/strict";
import { it } from "node:test";
import { checkValue } from "@earendil-works/pi-roam/v1";
import { WorkflowDefinition } from "../workflow.ts";

it("validates a nonempty ordered list of prompts and rejects unsupported action tags", () => {
	const trigger = { kind: "idle", minutes: 30 };
	const actions = [
		{ kind: "prompt", prompt: "First prompt" },
		{ kind: "prompt", prompt: "Second prompt" },
	];
	const definition = { name: "Idle check", trigger, actions };
	assert.equal(checkValue(WorkflowDefinition, definition), undefined);
	assert.equal(checkValue(WorkflowDefinition, { ...definition, actions: [...actions].reverse() }), undefined);
	for (const invalid of [
		[],
		[{ kind: "reset" }],
		[{ kind: "command", id: "command" }],
		[{ kind: "prompt", prompt: "" }],
	]) {
		assert.notEqual(checkValue(WorkflowDefinition, { ...definition, actions: invalid }), undefined);
	}
});
