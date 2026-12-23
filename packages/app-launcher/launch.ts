import { spawn } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { DEFAULT, type Entry, SOURCE_ORDER, validateEntries } from "./entries.ts";

export function configPath(): string {
	return join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "pi", "app-launcher.json");
}

/** Reads the host file; only absence permits a lower-priority source. */
export async function fileEntries(path = configPath()): Promise<Entry[] | null> {
	let raw: string;
	try {
		raw = await readFile(path, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
	}
	return validateEntries(JSON.parse(raw));
}

/** Reads one source: undefined means the source is out of scope; null means there is no list. */
export type Sources = {
	session?: Entry[] | null;
	project?: Entry[] | null;
	file: () => Promise<Entry[] | null>;
	global?: Entry[] | null;
};

export function readSource(sources: Sources, source: (typeof SOURCE_ORDER)[number]) {
	return source === "default" ? DEFAULT : source === "file" ? sources.file() : sources[source];
}

/** Resolves the first available list without consulting lower-priority sources. */
export async function entries(sources: Sources): Promise<Entry[]> {
	for (const source of SOURCE_ORDER) {
		const list = await readSource(sources, source);
		if (list != null) return validateEntries(list);
	}
	throw new Error("Missing built-in launcher list");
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
