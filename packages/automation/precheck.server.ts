import type { Ctx, PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import {
	type Context,
	type Reference,
	type ThingId,
	until,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { callerKey, Things } from "@earendil-works/pi-roam/v1/server";
import { type MachineHost, type MachineKeep, reachMachine } from "@earendil-works/pi-roam/v1/server/environments";
import { SshHost, type SshHostId } from "@earendil-works/pi-roam/v1/ssh";

/** Exact configured location, captured by the backend and checked again at authorization. */
export type PrecheckTarget = { session: WorkspaceId; machine: ThingId; folder: string };
export type PrecheckResult = {
	outcome: "pass" | "nonzero" | "timeout" | "launch-error" | "unsupported" | "offline" | "denied" | "unknown";
	exitCode?: number;
	stdout?: string;
	stderr?: string;
	stdoutTruncated?: boolean;
	stderrTruncated?: boolean;
};

/** Captures the configured SSH destination as well as the thing ID, which survives address edits. Server context only. */
export async function precheckMachineIdentity(
	target: PrecheckTarget,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<string | null> {
	const { session: workspace, machine: thing } = target;
	const answer = await (await ctx.get(Things, {})).answerOf(
		{ workspace, thing, callerKey: callerKey({ kind: "server" }) },
		ctx,
	);
	if (answer?.kind === "pi.environments.this-device") return "local";
	if (answer?.kind !== SshHost.name) return null;
	const edit = withTicks(await ctx.get(SshHost.contract, { workspace, thing: thing as SshHostId }), "edit");
	if (!edit) return null;
	const [address, signIn, keys] = await Promise.all([
		until(edit.address, () => true, ctx),
		until(edit.signIn, () => true, ctx),
		until(edit.hostKey, () => true, ctx),
	]);
	return JSON.stringify([address.host, address.port ?? 22, address.user ?? null, signIn, keys]);
}

const LIMIT = 8192;

function outputCapture() {
	let text = "";
	let bytes = 0;
	let truncated = false;
	return {
		get text() {
			return text;
		},
		get truncated() {
			return truncated;
		},
		append(chunk: string) {
			if (truncated) return;
			for (const char of chunk) {
				bytes += Buffer.byteLength(char);
				if (bytes > LIMIT) {
					truncated = true;
					break;
				}
				text += char;
			}
		},
	};
}

/** Server reach supplies transport only. The caller owns approval and must never authorize as the server. */
export function createPrecheckExecutor(things: Reference<typeof Things>, keep: () => MachineKeep) {
	async function resolve(target: PrecheckTarget, ctx: Context): Promise<MachineHost | "offline" | "unsupported"> {
		if (!target.folder.startsWith("/") || target.folder.includes("\0")) return "unsupported";
		const current = keep();
		let host: MachineHost | undefined;
		try {
			host = await reachMachine(
				things,
				{
					status: (machine) => current.status(machine),
					reach: async (machine, kind, context) =>
						kind === "pi.environments.this-device" || kind === "pi.ssh.host"
							? current.reach(machine, kind, context)
							: undefined,
				},
				target.session,
				target.machine,
				ctx,
			);
		} catch {
			return "offline";
		}
		if (!host || host.platform !== "posix") return "unsupported";
		// The API's POSIX platform also includes macOS. Use only a fixed, clean probe, never editor input.
		try {
			const stdout = outputCapture();
			const probe = await host.env.exec(
				["/bin/bash", "--noprofile", "--norc", "-c", "exec uname -s"],
				{
					inheritEnv: false,
					env: { PATH: "/usr/bin:/bin", LANG: "C" },
					timeout: 5,
					onOutput: (text, _ctx, { stream }) => {
						if (stream === "stdout") stdout.append(text);
					},
				},
				ctx,
			);
			if (!probe.ok)
				return probe.error.code === "unknown" || probe.error.code === "aborted" ? "offline" : "unsupported";
			return probe.value.exitCode === 0 && stdout.text.trim() === "Linux" ? host : "unsupported";
		} catch {
			return "offline";
		}
	}

	return {
		async support(target: PrecheckTarget, ctx: Context): Promise<"supported" | "offline" | "unsupported"> {
			const host = await resolve(target, ctx);
			return typeof host === "string" ? host : "supported";
		},
		async run(
			target: PrecheckTarget,
			{ command, timeoutSeconds }: { command: string; timeoutSeconds: number },
			authorize: () => Promise<boolean>,
			ctx: Context,
		): Promise<PrecheckResult> {
			if (
				!command.trim() ||
				command.includes("\0") ||
				!Number.isSafeInteger(timeoutSeconds) ||
				timeoutSeconds < 1 ||
				timeoutSeconds > 2147483
			)
				return { outcome: "launch-error" };
			const host = await resolve(target, ctx);
			if (typeof host === "string") return { outcome: host };
			const stdout = outputCapture();
			const stderr = outputCapture();
			try {
				if (!(await authorize()) || ctx.abortSignal?.aborted) return { outcome: "denied" };
			} catch {
				return { outcome: "denied" };
			}
			try {
				// The environment owns the deadline and kills the command group. This is not a sandbox:
				// detached services can escape. Do not retry on a lost exec reply.
				const result = await host.env.exec(
					["/bin/bash", "--noprofile", "--norc", "-c", command],
					{
						cwd: target.folder,
						inheritEnv: false,
						env: { HOME: host.home, PATH: "/usr/bin:/bin", LANG: "C" },
						timeout: timeoutSeconds,
						onOutput: (text, _ctx, { stream }) => (stream === "stdout" ? stdout : stderr).append(text),
					},
					ctx,
				);
				const logs = {
					stdout: stdout.text,
					stderr: stderr.text,
					stdoutTruncated: stdout.truncated,
					stderrTruncated: stderr.truncated,
				};
				if (result.ok) {
					const { exitCode } = result.value;
					return { ...logs, outcome: exitCode === 0 ? "pass" : "nonzero", exitCode };
				}
				switch (result.error.code) {
					case "timeout":
						return { ...logs, outcome: "timeout" };
					case "spawn_error":
					case "shell_unavailable":
						return { outcome: "launch-error" };
					default:
						return { outcome: "unknown" };
				}
			} catch {
				return { outcome: "unknown" };
			}
		},
	};
}
