import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, sessionOf, until, Workspace } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { OneThing } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	openPage,
	owner,
	targetPath,
	thingsStore,
	within,
} from "@earendil-works/pi-roam/v1/testing";
import { Launcher, LauncherSettingsKind } from "../own.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

test(
	"Settings uses a JSON dialog and toggles the global file for a project",
	{
		skip: BROWSER_SKIP,
		timeout: 60_000,
	},
	async (t) => {
		const { server, browser, as, open, close } = await openPage(
			{ plugins: [ROOT], as: owner, viewport: DESKTOP },
			context,
		);
		t.after(() => close(context));
		const oldConfig = process.env.XDG_CONFIG_HOME;
		process.env.XDG_CONFIG_HOME = server.home;
		t.after(() => {
			if (oldConfig === undefined) delete process.env.XDG_CONFIG_HOME;
			else process.env.XDG_CONFIG_HOME = oldConfig;
		});
		const config = join(server.home, "pi", "app-launcher.json");
		await mkdir(dirname(config), { recursive: true });
		await writeFile(config, JSON.stringify([{ id: "file", label: "File", executable: "/bin/true", args: [] }]));
		const { pi } = await thingsStore(server.host, context);
		const thing = await server.host.root(
			async (ctx) => {
				const ref = await ctx.get(OneThing, { kind: LauncherSettingsKind.name });
				return until(ref.thing, (value) => !!value, ctx);
			},
			within("find launcher settings", context),
		);
		assert.ok(thing);
		await open(targetPath([pi], { kind: "thing", thing, workspace: pi }, { kind: "settings" }));
		const active = (source: string) =>
			`document.querySelector('[data-launcher-source="${source}"]')?.dataset.launcherStatus === "active"`;
		await browser.wait(active("file"));
		const change = async (value: string) => {
			await browser.evaluate(
				`(() => { const field = document.querySelector("[data-launcher-json]"); field.focus(); field.select(); })()`,
			);
			await browser.call("Input.insertText", { text: value });
			await browser.click("[data-launcher-json-save]");
		};
		await browser.click("[data-launcher-json-open]");
		await browser.wait(`document.querySelector("[data-launcher-json]") !== null`);
		await change("{}");
		await browser.wait(`document.querySelector('[data-error-line]')?.textContent.includes("must be an array")`);
		await change("[]");
		await browser.wait(`document.querySelector("[data-launcher-json]") === null`);
		assert.equal(await browser.evaluate(active("file")), true);

		const client = await server.client(as, context);
		const { project, session } = await client.root(
			async (ctx) => {
				const root = await ctx.get(Workspace, { workspace: pi });
				const { workspace: project } = await root.makeWorkspace!(
					{ kind: Project.name, name: "Demo", input: { folder: server.home } },
					ctx,
				);
				const ref = await ctx.get(Workspace, { workspace: project });
				const { workspace: session } = await ref.makeWorkspace!(
					{ kind: SessionWorkspace.name, name: "Review", input: {} },
					ctx,
				);
				return { project, session };
			},
			within("make project and session", context),
		);
		const listings = () =>
			client.root(
				async (ctx) => {
					const launcher = await ctx.get(Launcher, { session: sessionOf(session) });
					return launcher.list(ctx);
				},
				within("list launchers", context),
			);
		assert.deepEqual(await listings(), [{ id: "file", label: "File" }]);
		await open(targetPath([pi, project], { kind: "thing", thing, workspace: project }, { kind: "settings" }));
		await browser.click("[data-things-override]");
		await browser.wait(`!location.pathname.endsWith("/${thing}/settings")`);
		await browser.wait(active("file"));
		await browser.click("[data-launcher-file-switch]");
		await browser.wait(active("global"));
		assert.deepEqual(await listings(), []);
		await browser.reload();
		await browser.wait(active("global"));
		assert.deepEqual(browser.errors, []);
	},
);
