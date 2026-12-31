import { int, lit, obj, oneOf, opt, str, union } from "@earendil-works/pi-roam/v1";

/** Decode pre-upgrade command rows so the store can fence them; no command dispatch remains. */
export const CommandSelection = obj({
	id: str({ min: 1, max: 200 }),
	version: int({ min: 1 }),
	argument: opt(str({ max: 20_000 })),
});

/** Admission is final for the scheduler, even when the prompt is still queued. */
export const AdmissionOutcome = union([
	obj({ outcome: lit("accepted") }),
	obj({ outcome: oneOf("skip", "failed"), reason: str({ min: 1, max: 500 }) }),
]);
