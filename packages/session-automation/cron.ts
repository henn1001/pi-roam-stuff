import { invalid } from "@earendil-works/pi-roam/v1";

const DAY = 86_400_000;

/** A parsed five-field cron expression and the explicit IANA zone used for its wall clock. */
export type CalendarCron = {
	readonly minutes: readonly number[];
	readonly hours: readonly number[];
	readonly dates: ReadonlySet<number>;
	readonly months: ReadonlySet<number>;
	readonly weekdays: ReadonlySet<number>;
	readonly dateWildcard: boolean;
	readonly weekdayWildcard: boolean;
	readonly clock: Intl.DateTimeFormat;
	readonly offsets: Intl.DateTimeFormat;
};

export function parseCron(expression: string, timeZone: string): CalendarCron {
	const parts = expression.trim().split(/\s+/);
	if (parts.length !== 5) throw invalid("args", "automation: cron requires five fields");
	if (!/^[A-Za-z][A-Za-z0-9_+./-]*$/.test(timeZone)) throw invalid("args", "automation: use an IANA time zone");
	let clock: Intl.DateTimeFormat;
	let offsets: Intl.DateTimeFormat;
	try {
		clock = new Intl.DateTimeFormat("en-CA", {
			timeZone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
		});
		offsets = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "longOffset" });
	} catch (error) {
		if (!(error instanceof RangeError)) throw error;
		throw invalid("args", `automation: unknown IANA time zone ${timeZone}`);
	}
	const [minute, hour, date, month, weekday] = parts as [string, string, string, string, string];
	return {
		minutes: [...field(minute, 0, 59)].sort((a, b) => a - b),
		hours: [...field(hour, 0, 23)].sort((a, b) => a - b),
		dates: field(date, 1, 31),
		months: field(month, 1, 12),
		weekdays: new Set([...field(weekday, 0, 7)].map((day) => day % 7)),
		dateWildcard: date.startsWith("*"),
		weekdayWildcard: weekday.startsWith("*"),
		clock,
		offsets,
	};
}

/** A field supports integers, ranges, lists, and steps on ranges or the wildcard. */
function field(text: string, min: number, max: number): Set<number> {
	const out = new Set<number>();
	for (const term of text.split(",")) {
		const match = /^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(term);
		if (match === null) throw invalid("args", `automation: invalid cron field ${text}`);
		const [, range = "", rawStep] = match;
		const [start = min, end = start] = range === "*" ? [min, max] : range.split("-").map(Number);
		const step = rawStep === undefined ? 1 : Number(rawStep);
		if (
			start < min ||
			end > max ||
			start > end ||
			!Number.isSafeInteger(step) ||
			step < 1 ||
			(rawStep !== undefined && range !== "*" && !range.includes("-"))
		)
			throw invalid("args", `automation: cron field ${text} is outside ${min}–${max}`);
		for (let value = start; value <= end; value += step) out.add(value);
	}
	return out;
}

/** The next real instant after `after`. A missing wall minute is skipped; a repeated one uses its first instant. */
export function nextCron(cron: CalendarCron, after: number): number {
	const wall = (instant: number) => {
		const parts = Object.fromEntries(
			cron.clock.formatToParts(instant).map((part) => [part.type, Number(part.value)]),
		);
		return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!);
	};
	const offset = (instant: number) => {
		const text = cron.offsets.formatToParts(instant).find((part) => part.type === "timeZoneName")?.value;
		if (text === "GMT") return 0;
		const match = /^GMT([+-])(\d\d):(\d\d)(?::(\d\d))?$/.exec(text ?? "");
		if (match === null) throw new Error("automation: cannot read the time zone offset");
		return (
			(match[1] === "-" ? -1 : 1) * (Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? 0)) * 1000
		);
	};
	const firstDay = Math.floor(wall(after) / DAY) * DAY;
	for (let day = firstDay; day < firstDay + 3_000 * DAY; day += DAY) {
		const date = new Date(day);
		if (!cron.months.has(date.getUTCMonth() + 1)) continue;
		const dateMatches = cron.dates.has(date.getUTCDate());
		const weekdayMatches = cron.weekdays.has(date.getUTCDay());
		if (!(cron.dateWildcard || cron.weekdayWildcard ? dateMatches && weekdayMatches : dateMatches || weekdayMatches))
			continue;
		// Check both offsets around the calendar day, then verify each candidate on the wall clock.
		const offsets = [...new Set([offset(day - DAY), offset(day), offset(day + DAY), offset(day + 2 * DAY)])];
		for (const hour of cron.hours)
			for (const minute of cron.minutes) {
				const target = day + (hour * 60 + minute) * 60_000;
				const candidates = offsets.map((o) => target - o).filter((instant) => wall(instant) === target);
				const first = Math.min(...candidates);
				if (Number.isFinite(first) && first > after) return first;
			}
	}
	throw invalid("args", "automation: cron has no slot in the next eight years");
}
