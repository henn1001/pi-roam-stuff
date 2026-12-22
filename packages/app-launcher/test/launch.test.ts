import { strict as assert } from "node:assert";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { entries, launch } from "../launch.ts";

test("configuration is local, strict, and supplies a default", async () => {
	const dir = await mkdtemp(join(tmpdir(), "launcher-config-"));
	try {
		const path = join(dir, "config.json");
		assert.equal((await entries(path))[0]?.executable, "code");
		await writeFile(
			path,
			JSON.stringify([{ id: "editor", label: "Editor", executable: "/bin/true", args: ["{folder}"] }]),
		);
		assert.equal((await entries(path))[0]?.args[0], "{folder}");
		await writeFile(
			path,
			JSON.stringify([
				{ id: "a", label: "A", executable: "x", args: [] },
				{ id: "a", label: "B", executable: "y", args: [] },
			]),
		);
		await assert.rejects(entries(path), /Invalid/);
		await writeFile(path, "not json");
		await assert.rejects(entries(path));
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("launch passes the exact path as one argument and cwd without a shell", async () => {
	const dir = await mkdtemp(join(tmpdir(), "launcher-test-"));
	const folder = join(dir, "work tree ü; touch pwned");
	const script = join(dir, "capture");
	const output = join(dir, "output");
	await mkdir(folder);
	await writeFile(script, '#!/bin/sh\nprintf "%s\\n%s\\n%s" "$PWD" "$1" "$2" > "$3"\n', { mode: 0o755 });
	try {
		const oldDisplay = process.env.DISPLAY;
		process.env.DISPLAY = ":test";
		try {
			await launch({ id: "test", label: "Test", executable: script, args: ["{folder}", "a b", output] }, folder);
			let text: string | undefined;
			for (let i = 0; i < 100; i++) {
				try {
					text = await readFile(output, "utf8");
					break;
				} catch (error) {
					if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
					await new Promise((resolve) => setTimeout(resolve, 10));
				}
			}
			assert.equal(text, `${folder}\n${folder}\na b`);
			await assert.rejects(
				launch({ id: "missing", label: "Missing", executable: join(dir, "missing"), args: [] }, folder),
			);
			await assert.rejects(launch({ id: "x", label: "X", executable: script, args: [] }, join(dir, "gone")));
		} finally {
			if (oldDisplay === undefined) delete process.env.DISPLAY;
			else process.env.DISPLAY = oldDisplay;
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test("no display is refused before spawning", async () => {
	const display = process.env.DISPLAY,
		wayland = process.env.WAYLAND_DISPLAY;
	delete process.env.DISPLAY;
	delete process.env.WAYLAND_DISPLAY;
	try {
		await assert.rejects(
			launch({ id: "x", label: "X", executable: "/bin/true", args: [] }, tmpdir()),
			/no desktop display/,
		);
	} finally {
		if (display !== undefined) process.env.DISPLAY = display;
		if (wayland !== undefined) process.env.WAYLAND_DISPLAY = wayland;
	}
});
