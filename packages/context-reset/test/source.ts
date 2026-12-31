import { cp, mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** Copy one plugin source without pulling the checkout's node_modules into the plugin build. */
export async function resetSource(): Promise<string> {
	const root = await mkdtemp(join(homedir(), "context-reset-test-"));
	const source = fileURLToPath(new URL("../", import.meta.url));
	await cp(
		join(source, "../../test-fixtures/context-reset-inspect"),
		join(root, "test-fixtures/context-reset-inspect"),
		{ recursive: true },
	);
	const plugins = ["packages/context-reset", "test-fixtures/context-reset-inspect"];
	await writeFile(join(root, "package.json"), JSON.stringify({ chord: { plugins } }));
	const target = join(root, plugins[0]!);
	await mkdir(target, { recursive: true });
	for (const file of await readdir(source)) {
		if (/\.(ts|tsx|css|json)$/.test(file)) await cp(join(source, file), join(target, file));
	}
	return root;
}
