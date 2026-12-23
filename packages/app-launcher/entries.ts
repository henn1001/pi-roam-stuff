import { arr, obj, type Static, str } from "@earendil-works/pi-roam/v1";

/** An owner-trusted executable and literal arguments. `{folder}` occupies one entire argument. */
export const Entry = obj({ id: str(), label: str(), executable: str(), args: arr(str()) });
export type Entry = Static<typeof Entry>;

export const SOURCE_ORDER = ["session", "project", "file", "global", "default"] as const;

export const DEFAULT: Entry[] = [{ id: "vscode", label: "VS Code", executable: "code", args: ["{folder}"] }];

export function validateEntries(value: unknown): Entry[] {
	if (!Array.isArray(value)) throw new Error("App launcher configuration must be an array");
	const ids = new Set<string>();
	return value.map((item: unknown) => {
		if (item === null || typeof item !== "object") throw new Error("Invalid app launcher entry");
		const e = item as Record<string, unknown>;
		if (
			typeof e.id !== "string" ||
			!/^[a-zA-Z0-9_-]+$/.test(e.id) ||
			ids.has(e.id) ||
			typeof e.label !== "string" ||
			!e.label.trim() ||
			typeof e.executable !== "string" ||
			!e.executable ||
			e.executable.includes("\0") ||
			!Array.isArray(e.args) ||
			!e.args.every((x: unknown) => typeof x === "string" && !x.includes("\0"))
		) {
			throw new Error("Invalid app launcher entry");
		}
		ids.add(e.id);
		return { id: e.id, label: e.label, executable: e.executable, args: e.args as string[] };
	});
}
