import { strict as assert } from "node:assert";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { entries, fileEntries, launch } from "../launch.ts";

test("configuration is local, strict, and supplies a default", async () => {
	const dir = await mkdtemp(join(tmpdir(), "launcher-config-"));
	try {
		const path = join(dir, "config.json");
		assert.deepEqual(await entries({ file: () => fileEntries(path) }), [
			{ id: "vscode", label: "VS Code", executable: "code", args: ["{folder}"] },
		]);
		await writeFile(
			path,
			JSON.stringify([{ id: "editor", label: "Editor", executable: "/bin/true", args: ["{folder}"] }]),
		);
		assert.deepEqual(await entries({ file: () => fileEntries(path) }), [
			{ id: "editor", label: "Editor", executable: "/bin/true", args: ["{folder}"] },
		]);
		await writeFile(
			path,
			JSON.stringify([
				{ id: "a", label: "A", executable: "x", args: [] },
				{ id: "a", label: "B", executable: "y", args: [] },
			]),
		);
		await assert.rejects(entries({ file: () => fileEntries(path) }), /Invalid/);
		await writeFile(path, "not json");
		await assert.rejects(entries({ file: () => fileEntries(path) }));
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

test("the file replaces the saved list until removed; read and parse errors do not fall back", async (t) => {
	const dir = await mkdtemp(join(tmpdir(), "launcher-config-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const path = join(dir, "config.json");
	const saved = [{ id: "saved", label: "Saved", executable: "saved", args: [] }];
	const file = [{ id: "file", label: "File", executable: "file", args: [] }];
	assert.deepEqual(await entries({ file: () => fileEntries(path), global: saved }), saved);
	assert.deepEqual(await entries({ file: () => fileEntries(path), global: [] }), []);
	await writeFile(path, JSON.stringify(file));
	const neverRead = async () => {
		throw new Error("must not read the file");
	};
	assert.deepEqual(await entries({ session: [], project: saved, file: neverRead }), []);
	assert.deepEqual(await entries({ project: saved, file: neverRead }), saved);
	assert.deepEqual(await entries({ file: () => fileEntries(path) }), file);
	await writeFile(path, "[]");
	assert.deepEqual(await entries({ file: () => fileEntries(path) }), []);
	await writeFile(path, "not JSON");
	await assert.rejects(entries({ file: () => fileEntries(path) }), SyntaxError);
	await rm(path);
	assert.deepEqual(await entries({ file: () => fileEntries(path), global: saved }), saved);
	await assert.rejects(
		entries({ file: () => fileEntries(path), global: [...saved, ...saved] }),
		/Invalid app launcher entry/,
	);
	for (const entry of [
		{ ...saved[0]!, executable: "bad\0command" },
		{ ...saved[0]!, args: ["bad\0arg"] },
	]) {
		await assert.rejects(entries({ file: () => fileEntries(path), global: [entry] }), /Invalid app launcher entry/);
	}
	await mkdir(path);
	await assert.rejects(entries({ file: () => fileEntries(path) }), { code: "EISDIR" });
});
