import { spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

/** An owner-trusted executable and literal arguments. `{folder}` occupies one entire argument. */
export type Entry = { id: string; label: string; executable: string; args: string[] };

const DEFAULT: Entry[] = [{ id: "vscode", label: "VS Code", executable: "code", args: ["{folder}"] }];

/** Reads only host configuration, never a project or a client-supplied command. */
export async function entries(
	path = join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "pi", "app-launcher.json"),
): Promise<Entry[]> {
	let raw: string;
	try {
		raw = await readFile(path, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return DEFAULT;
		throw error;
	}
	const value: unknown = JSON.parse(raw);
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

/** Starts the trusted entry in the exact session folder; success means only that the process spawned. */
export async function launch(entry: Entry, folder: string): Promise<void> {
	if (process.platform !== "linux") throw new Error("App launcher currently supports Linux only");
	if (!isAbsolute(folder) || !(await stat(folder)).isDirectory())
		throw new Error("The session folder is not an existing absolute directory");
	if (!process.env.DISPLAY && !(process.env.WAYLAND_DISPLAY && process.env.XDG_RUNTIME_DIR))
		throw new Error("The Pi server has no desktop display");
	const env: NodeJS.ProcessEnv = {};
	for (const key of [
		"PATH",
		"HOME",
		"USER",
		"LOGNAME",
		"LANG",
		"LC_ALL",
		"DISPLAY",
		"WAYLAND_DISPLAY",
		"XDG_RUNTIME_DIR",
		"XDG_CONFIG_HOME",
		"XDG_CURRENT_DESKTOP",
		"XDG_SESSION_TYPE",
		"DBUS_SESSION_BUS_ADDRESS",
		"XAUTHORITY",
	]) {
		if (process.env[key] !== undefined) env[key] = process.env[key];
	}
	const child = spawn(
		entry.executable,
		entry.args.map((arg) => (arg === "{folder}" ? folder : arg)),
		{
			cwd: folder,
			env,
			shell: false,
			detached: true,
			stdio: "ignore",
		},
	);
	await new Promise<void>((resolve, reject) => {
		child.once("error", reject);
		child.once("spawn", resolve);
	});
	child.unref();
}
