import { cp, mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Copy one plugin source without pulling the checkout's node_modules into the plugin build. */
export async function resetSource(automation = false): Promise<string> {
	const root = await mkdtemp(join(homedir(), "context-reset-test-"));
	const packages = fileURLToPath(new URL("../../", import.meta.url));
	const plugins = [
		"packages/context-reset",
		"test-fixtures/context-reset-inspect",
		...(automation ? ["packages/session-automation"] : []),
	];
	await cp(
		join(packages, "../test-fixtures/context-reset-inspect"),
		join(root, "test-fixtures/context-reset-inspect"),
		{ recursive: true },
	);
	await writeFile(join(root, "package.json"), JSON.stringify({ chord: { plugins } }));
	for (const name of ["context-reset", "session-automation"]) {
		const target = join(root, "packages", name);
		await mkdir(target, { recursive: true });
		for (const file of await readdir(join(packages, name))) {
			if (name === "session-automation" && !automation && !["command-contract.ts", "plugin.ts"].includes(file))
				continue;
			if (/\.(ts|tsx|css|json)$/.test(file)) await cp(join(packages, name, file), join(target, file));
		}
	}
	return root;
}
