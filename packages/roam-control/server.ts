import { isAbsolute } from "node:path";
import { type Api, getSupportedThinkingLevels, type Model, type ModelThinkingLevel } from "@earendil-works/pi-ai";
import {
	checkValue,
	contribute,
	defineFacet,
	idOf,
	obj,
	opt,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	RolePlaces,
	SessionId,
	type Static,
	str,
	ThingsList,
	TypedPath,
	until,
	Workspace,
	WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { type MachineId, Machines, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { ModelProvider, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { Http, OneThing, ServerRuntime, Things, thingAs } from "@earendil-works/pi-roam/v1/server";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { AgentKind, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { roamControl } from "./plugin.ts";

const Create = obj({ project: opt(WorkspaceId), name: str({ min: 1, max: 200 }), path: opt(TypedPath) });
const Send = obj({
	text: str({ min: 1, max: 100000 }),
	requestId: str({ min: 1, max: 200 }),
	whenBusy: opt(str()),
	model: opt(str({ min: 1, max: 500 })),
});
const path = roamControl.route("").slice(0, -1);

export async function configureThenSend<T>(
	configure: () => Promise<T>,
	send: (configured: T) => Promise<void>,
): Promise<void> {
	await send(await configure());
}

export default defineFacet((host) => {
	contribute(host, roamControl.id("http"), (self) => {
		const things = self.get(Things, {});
		const runtime = self.registry(ServerRuntime);
		const asProvider = thingAs(self, ModelProvider);
		self.contribute(Http, {
			routes: {
				[`GET ${path}/:op`]: {
					handler: async (req, ctx) => {
						const principal = ctx.principal as PiRoamPrincipal | undefined;
						if (principal?.kind !== "person") return { kind: "error", status: 401 };
						return runtime.value.host.root(async (root) => {
							if (principal.person !== (await things.owner({}, root)))
								return { kind: "error", status: 403 } as const;
							const kind =
								req.params.op === "projects"
									? Project.name
									: req.params.op === "sessions"
										? SessionWorkspace.name
										: undefined;
							if (!kind) return { kind: "error", status: 404 } as const;
							const project = req.query.get("project");
							if (
								project !== null &&
								(kind !== SessionWorkspace.name ||
									checkValue(WorkspaceId, project) !== undefined ||
									req.query.getAll("project").length !== 1)
							)
								return { kind: "error", status: 400 } as const;
							return runtime.value.host.root(
								async (personCtx) => {
									if (project !== null) {
										const place = await personCtx.get(Workspace, {
											workspace: project as Static<typeof WorkspaceId>,
										});
										if (!place.info.value.present || place.info.value.kind !== Project.name)
											return { kind: "error", status: 400 } as const;
									}
									const places = await personCtx.get(RolePlaces, {
										under: project === null ? PI_WORKSPACE : (project as Static<typeof WorkspaceId>),
										kind,
										containers: false,
										makes: "",
										activity: true,
									});
									const watch = await places.list.watch(personCtx);
									const rows = watch.value.rows;
									await watch.stop();
									const device = (await personCtx.get(OneThing, { kind: ThisDevice.name })).thing.value;
									const value = [];
									for (const { workspace, name, path: workspacePath, activity } of rows) {
										let location:
											| Extract<
													NonNullable<Awaited<ReturnType<typeof nearestDefaults>>["location"]>,
													{ kind: "folder" }
											  >["location"]
											| null
											| undefined;
										let selected: Awaited<ReturnType<typeof nearestDefaults>>["model"] | undefined;
										if (kind === Project.name) {
											const defaults = await nearestDefaults(workspace, personCtx);
											selected = defaults.model;
											const choice = defaults.location;
											location = choice?.kind === "folder" ? choice.location : null;
										} else {
											const agents = await personCtx.get(ThingsList, {
												workspace,
												kind: AgentKind.name,
												from: "",
											});
											const listed = await agents.list.watch(personCtx);
											const row = listed.value.rows.findLast((row) => row.from === null && !row.hidden);
											await listed.stop();
											const id = row && idOf(AgentKind, row);
											const agent = id
												? await personCtx.get(AgentKind.contract, { workspace, thing: id })
												: null;
											const settings = await agent?.settings.watch(personCtx);
											const setting = settings?.value.rows.find(
												(entry) => entry.conversation === agent?.main.value,
											);
											await settings?.stop();
											location = setting?.location === undefined ? agent?.location.value : setting.location;
											selected = setting?.model === undefined ? agent?.model.value : setting.model;
										}
										let folder = null;
										if (location) {
											let machine = null;
											if (location.machine !== device) {
												const machines = await personCtx.get(Machines, { workspace });
												const listed = await machines.machines.watch(personCtx);
												machine =
													listed.value.rows.find((row) => row.machine === location.machine)?.name ??
													location.machine;
												await listed.stop();
											}
											folder = { path: location.folder, machine };
										}
										let model = null;
										if (selected) {
											const catalog = await personCtx.get(SessionModels, {
												workspace,
												agents: kind === Project.name ? "new" : "own",
											});
											await until(catalog.complete, (complete) => complete, personCtx);
											const providers = await catalog.listed.watch(personCtx);
											const listed = providers.value.rows.find((row) => row.provider === selected.provider);
											const providerType = listed
												? (await asProvider({ workspace: PI_WORKSPACE, thing: selected.provider }, root))
														.info.value.providerType
												: null;
											model = { ...selected, providerName: listed?.name ?? selected.provider, providerType };
											await providers.stop();
										}
										value.push({ workspace, name, workspacePath, folder, activity: activity ?? null, model });
									}
									return { kind: "json", value } as const;
								},
								root,
								{ principal },
							);
						}, ctx);
					},
				},
				[`POST ${path}/sessions`]: {
					handler: async (req, ctx) => {
						const principal = ctx.principal as PiRoamPrincipal | undefined;
						if (principal?.kind !== "person") return { kind: "error", status: 401 };
						return runtime.value.host.root(async (root) => {
							if (principal.person !== (await things.owner({}, root)))
								return { kind: "error", status: 403 } as const;
							const input = await req.json();
							if (checkValue(Create, input) !== undefined) return { kind: "error", status: 400 } as const;
							const { project, name, path: folder } = input as Static<typeof Create>;
							if (!name.trim() || (folder !== undefined && !isAbsolute(folder)))
								return { kind: "error", status: 400 } as const;
							return runtime.value.host.root(
								async (personCtx) => {
									const place = await personCtx.get(Workspace, { workspace: project ?? PI_WORKSPACE });
									if (
										!place.info.value.present ||
										(project !== undefined && place.info.value.kind !== Project.name)
									)
										return { kind: "error", status: 400 } as const;
									const make = withTicks(place, "make");
									if (!make) return { kind: "error", status: 403 } as const;
									let location:
										| { kind: "folder"; location: { machine: MachineId; folder: typeof folder } }
										| undefined;
									if (folder !== undefined) {
										const machine = (await personCtx.get(OneThing, { kind: ThisDevice.name })).thing
											.value as MachineId;
										if (!machine) throw new Error("roam-control: This device is unavailable");
										location = { kind: "folder" as const, location: { machine, folder } };
									}
									return {
										kind: "json",
										value: await make.makeWorkspace(
											{
												kind: SessionWorkspace.name,
												name: name.trim(),
												input: location ? { location } : {},
											},
											personCtx,
										),
									} as const;
								},
								root,
								{ principal },
							);
						}, ctx);
					},
				},
				[`POST ${path}/sessions/:session/:op`]: {
					handler: async (req, ctx) => {
						const principal = ctx.principal as PiRoamPrincipal | undefined;
						if (principal?.kind !== "person") return { kind: "error", status: 401 };
						return runtime.value.host.root(async (root) => {
							if (principal.person !== (await things.owner({}, root)))
								return { kind: "error", status: 403 } as const;
							const session = req.params.session;
							if (checkValue(SessionId, session) !== undefined) return { kind: "error", status: 400 } as const;
							if (req.params.op === "stop")
								return {
									kind: "json",
									value: await (
										await root.get(SessionControl, { session: session as Static<typeof SessionId> })
									).stop({}, root),
								} as const;
							if (req.params.op !== "send") return { kind: "error", status: 404 } as const;
							const data = await req.json();
							if (checkValue(Send, data) !== undefined) return { kind: "error", status: 400 } as const;
							const { text, requestId, whenBusy, model } = data as Static<typeof Send>;
							if (whenBusy !== undefined && whenBusy !== "steer" && whenBusy !== "followUp")
								return { kind: "error", status: 400 } as const;
							let configureModel: (() => Promise<ConversationKey>) | undefined;
							if (model !== undefined) {
								const workspace = session as unknown as Static<typeof WorkspaceId>;
								const agents = await root.get(ThingsList, { workspace, kind: AgentKind.name, from: "" });
								const listed = await agents.list.watch(root);
								const row = listed.value.rows.findLast((entry) => entry.from === null && !entry.hidden);
								await listed.stop();
								const id = row && idOf(AgentKind, row);
								if (!id) return { kind: "error", status: 400 } as const;
								const agent = await root.get(AgentKind.contract, { workspace, thing: id });
								const main = agent.main.value;
								if (!main) return { kind: "error", status: 400 } as const;
								const settings = await agent.settings.watch(root);
								const current = settings.value.rows.find((entry) => entry.conversation === main)?.model;
								await settings.stop();
								const catalog = await root.get(SessionModels, { workspace, agents: "own" });
								await until(catalog.complete, (complete) => complete, root);
								const worker = withTicks(catalog, "worker");
								if (!worker) return { kind: "error", status: 403 } as const;
								const providers = await worker.list({}, root);
								const providerTypes = await Promise.all(
									providers.map(
										async (provider) =>
											(await asProvider({ workspace: PI_WORKSPACE, thing: provider.provider }, root)).info
												.value.providerType,
									),
								);
								const levels = ["off", "minimal", "low", "medium", "high", "xhigh", "max"];
								const matches = providers.flatMap((provider, index) =>
									provider.models.flatMap((entry) => {
										const bases = [entry.model, `${providerTypes[index]}/${entry.model}`];
										return bases.flatMap((base) =>
											model === base
												? [
														{
															provider: provider.provider,
															model: entry.model,
															thinking:
																(current === undefined
																	? agent.model.value?.thinking
																	: current?.thinking) ?? "",
														},
													]
												: levels
														.filter((level) => model === `${base}:${level}`)
														.map((thinking) => ({
															provider: provider.provider,
															model: entry.model,
															thinking,
														})),
										);
									}),
								);
								const unique = matches.filter(
									(match, index) =>
										matches.findIndex(
											(other) =>
												other.provider === match.provider &&
												other.model === match.model &&
												other.thinking === match.thinking,
										) === index,
								);
								if (unique.length !== 1 || !unique[0]!.thinking) return { kind: "error", status: 400 } as const;
								const choice = unique[0]!;
								const definition = (await worker.definition(
									{ provider: choice.provider, model: choice.model },
									root,
								)) as Record<string, unknown> | null;
								if (
									!definition ||
									typeof definition !== "object" ||
									Array.isArray(definition) ||
									typeof definition.reasoning !== "boolean" ||
									(definition.thinkingLevelMap !== undefined &&
										(definition.thinkingLevelMap === null ||
											typeof definition.thinkingLevelMap !== "object" ||
											Array.isArray(definition.thinkingLevelMap) ||
											Object.entries(definition.thinkingLevelMap).some(
												([key, value]) =>
													!levels.includes(key) || (value !== null && typeof value !== "string"),
											)))
								)
									throw new Error("roam-control: invalid model definition");
								if (
									!getSupportedThinkingLevels(definition as unknown as Model<Api>).includes(
										choice.thinking as ModelThinkingLevel,
									)
								)
									return { kind: "error", status: 400 } as const;
								if (agent.main.value !== main) return { kind: "error", status: 400 } as const;
								const configure = withTicks(agent, "configure");
								if (!configure) return { kind: "error", status: 403 } as const;
								configureModel = async () => {
									await configure.setModel(
										{
											conversation: main,
											model: { ...choice, thinking: choice.thinking as ModelThinkingLevel },
										},
										root,
									);
									if (agent.main.value !== main)
										throw new Error("roam-control: main conversation changed during configuration");
									return main;
								};
							}
							await configureThenSend(
								async () => configureModel?.(),
								async (conversation) => {
									await (
										await root.get(SessionControl, { session: session as Static<typeof SessionId> })
									).send(
										{
											text,
											requestId,
											whenBusy,
											...(conversation === undefined ? {} : { conversation }),
											author: { kind: "person", person: principal.person, name: principal.name },
										},
										root,
									);
								},
							);
							return { kind: "json", value: { sent: true } } as const;
						}, ctx);
					},
				},
				[`GET ${path}/sessions/:session/answers`]: {
					handler: async (req, ctx) => {
						const principal = ctx.principal as PiRoamPrincipal | undefined;
						if (principal?.kind !== "person") return { kind: "error", status: 401 };
						return runtime.value.host.root(async (root) => {
							if (principal.person !== (await things.owner({}, root)))
								return { kind: "error", status: 403 } as const;
							const session = req.params.session;
							if (checkValue(SessionId, session) !== undefined) return { kind: "error", status: 400 } as const;
							const raw = req.query.get("entries") ?? "50";
							const entries = Number(raw);
							if (!/^\d+$/.test(raw) || !Number.isInteger(entries) || entries < 1 || entries > 100)
								return { kind: "error", status: 400 } as const;
							return {
								kind: "json",
								value: await (
									await root.get(SessionControl, { session: session as Static<typeof SessionId> })
								).answer({ entries }, root),
							} as const;
						}, ctx);
					},
				},
			},
		});
	});
});
