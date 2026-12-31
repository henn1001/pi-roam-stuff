import type { WorkflowTrigger } from "./workflow.ts";

export const TRIGGER_GROUPS = [
	["One-time", [["delay", "After a delay"]]],
	[
		"Recurring",
		[
			["hourly", "Hourly"],
			["daily", "Daily"],
			["weekdays", "Weekdays"],
			["weekly", "Weekly"],
			["interval", "Fixed interval"],
			["cron", "Cron schedule"],
		],
	],
	["Session activity", [["idle", "When the session goes idle"]]],
] as const;

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export type TriggerOption = (typeof TRIGGER_GROUPS)[number][1][number][0];

/** The editor's controls. Only the existing WorkflowTrigger union is saved. */
type TriggerFields = {
	kind: TriggerOption;
	minutes: string;
	time: string;
	day: string;
	expression: string;
	timeZone: string;
};

export function isCalendar(kind: TriggerOption): boolean {
	return kind === "daily" || kind === "weekdays" || kind === "weekly";
}

/** Recognize only cron expressions the preset controls can represent without changing the schedule. */
export function triggerFields(trigger: WorkflowTrigger): TriggerFields {
	const fields: TriggerFields = {
		kind: trigger.kind,
		minutes: trigger.kind === "cron" ? "30" : String(trigger.minutes),
		time: "09:00",
		day: "1",
		expression: "",
		timeZone: "UTC",
	};
	if (trigger.kind === "interval" && trigger.minutes === 60) fields.kind = "hourly";
	if (trigger.kind !== "cron") return fields;
	fields.expression = trigger.expression;
	fields.timeZone = trigger.timeZone;
	const match = /^(\d{1,2}) (\d{1,2}) \* \* (\*|1-5|[0-7])$/.exec(trigger.expression);
	if (match !== null && Number(match[1]) < 60 && Number(match[2]) < 24) {
		const weekday = match[3];
		fields.kind = weekday === "*" ? "daily" : weekday === "1-5" ? "weekdays" : "weekly";
		fields.time = `${match[2]!.padStart(2, "0")}:${match[1]!.padStart(2, "0")}`;
		if (fields.kind === "weekly") fields.day = String(Number(weekday) % 7);
	}
	return fields;
}

export function workflowTrigger(fields: TriggerFields, before?: WorkflowTrigger): WorkflowTrigger {
	const { kind, minutes, expression, timeZone, time, day } = fields;
	// Keep the stored spelling on an unchanged trigger so a name or prompt edit does not reschedule it.
	if (before !== undefined && JSON.stringify(fields) === JSON.stringify(triggerFields(before))) return before;
	if (kind === "hourly") return { kind: "interval", minutes: 60 };
	if (kind === "cron") return { kind, expression: expression.trim(), timeZone: timeZone.trim() };
	if (kind === "delay" || kind === "interval" || kind === "idle") return { kind, minutes: Number(minutes) };
	const [hour, minute] = time.split(":").map(Number);
	const weekday = kind === "daily" ? "*" : kind === "weekdays" ? "1-5" : day;
	return { kind: "cron", expression: `${minute} ${hour} * * ${weekday}`, timeZone: timeZone.trim() };
}
