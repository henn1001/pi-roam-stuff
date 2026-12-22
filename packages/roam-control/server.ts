import { isAbsolute } from "node:path";
import { checkValue, contribute, defineFacet, idOf, obj, opt, PI_WORKSPACE, SessionId, ThingsList, type PiRoamPrincipal, RolePlaces, str, TypedPath, Workspace, WorkspaceId, withTicks, type Static } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import { Machines, ThisDevice, type MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Http, OneThing, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { roamControl } from "./plugin.ts";

const Create = obj({ project: opt(WorkspaceId), name: str({ min: 1, max: 200 }), path: opt(TypedPath) });
const Send = obj({ text: str({ min: 1, max: 100000 }), requestId: str({ min: 1, max: 200 }), whenBusy: opt(str()) });
const path = roamControl.route("").slice(0, -1);

export default defineFacet((host) => {
  contribute(host, roamControl.id("http"), (self) => {
    const things = self.get(Things, {});
    const runtime = self.registry(ServerRuntime);
    self.contribute(Http, { routes: {
      [`GET ${path}/:op`]: { handler: async (req, ctx) => {
        const principal = ctx.principal as PiRoamPrincipal | undefined;
        if (principal?.kind !== "person") return { kind: "error", status: 401 };
        return runtime.value.host.root(async (root) => {
          if (principal.person !== await things.owner({}, root)) return { kind: "error", status: 403 } as const;
          const kind = req.params.op === "projects" ? Project.name : req.params.op === "sessions" ? SessionWorkspace.name : undefined;
          if (!kind) return { kind: "error", status: 404 } as const;
          const project = req.query.get("project");
          if (project !== null && (kind !== SessionWorkspace.name || checkValue(WorkspaceId, project) !== undefined || req.query.getAll("project").length !== 1)) return { kind: "error", status: 400 } as const;
          return runtime.value.host.root(async (personCtx) => {
            if (project !== null) {
              const place = await personCtx.get(Workspace, { workspace: project as Static<typeof WorkspaceId> });
              if (!place.info.value.present || place.info.value.kind !== Project.name) return { kind: "error", status: 400 } as const;
            }
            const places = await personCtx.get(RolePlaces, { under: project === null ? PI_WORKSPACE : project as Static<typeof WorkspaceId>, kind, containers: false, makes: "", activity: true });
            const watch = await places.list.watch(personCtx);
            const rows = watch.value.rows;
            await watch.stop();
            const device = (await personCtx.get(OneThing, { kind: ThisDevice.name })).thing.value;
            const value = [];
            for (const { workspace, name, path: workspacePath, activity } of rows) {
              let location;
              if (kind === Project.name) {
                const choice = (await nearestDefaults(workspace, personCtx)).location;
                location = choice?.kind === "folder" ? choice.location : null;
              } else {
                const agents = await personCtx.get(ThingsList, { workspace, kind: AgentKind.name, from: "" });
                const listed = await agents.list.watch(personCtx);
                const row = listed.value.rows.findLast((row) => row.from === null && !row.hidden);
                await listed.stop();
                const id = row && idOf(AgentKind, row);
                const agent = id ? await personCtx.get(AgentKind.contract, { workspace, thing: id }) : null;
                const settings = await agent?.settings.watch(personCtx);
                const setting = settings?.value.rows.find((entry) => entry.conversation === agent?.main.value);
                await settings?.stop();
                location = setting?.location === undefined ? agent?.location.value : setting.location;
              }
              let folder = null;
              if (location) {
                let machine = null;
                if (location.machine !== device) {
                  const machines = await personCtx.get(Machines, { workspace });
                  const listed = await machines.machines.watch(personCtx);
                  machine = listed.value.rows.find((row) => row.machine === location.machine)?.name ?? location.machine;
                  await listed.stop();
                }
                folder = { path: location.folder, machine };
              }
              value.push({ workspace, name, workspacePath, folder, activity: activity ?? null });
            }
            return { kind: "json", value } as const;
          }, root, { principal });
        }, ctx);
      } },
      [`POST ${path}/sessions`]: { handler: async (req, ctx) => {
        const principal = ctx.principal as PiRoamPrincipal | undefined;
        if (principal?.kind !== "person") return { kind: "error", status: 401 };
        return runtime.value.host.root(async (root) => {
          if (principal.person !== await things.owner({}, root)) return { kind: "error", status: 403 } as const;
          const input = await req.json();
          if (checkValue(Create, input) !== undefined) return { kind: "error", status: 400 } as const;
          const { project, name, path: folder } = input as Static<typeof Create>;
          if (!name.trim() || (folder !== undefined && !isAbsolute(folder))) return { kind: "error", status: 400 } as const;
          return runtime.value.host.root(async (personCtx) => {
            const place = await personCtx.get(Workspace, { workspace: project ?? PI_WORKSPACE });
            if (!place.info.value.present || (project !== undefined && place.info.value.kind !== Project.name)) return { kind: "error", status: 400 } as const;
            const make = withTicks(place, "make");
            if (!make) return { kind: "error", status: 403 } as const;
            let location;
            if (folder !== undefined) {
              const machine = (await personCtx.get(OneThing, { kind: ThisDevice.name })).thing.value as MachineId;
              if (!machine) throw new Error("roam-control: This device is unavailable");
              location = { kind: "folder" as const, location: { machine, folder } };
            }
            return { kind: "json", value: await make.makeWorkspace({ kind: SessionWorkspace.name, name: name.trim(), input: location ? { location } : {} }, personCtx) } as const;
          }, root, { principal });
        }, ctx);
      } },
      [`POST ${path}/sessions/:session/:op`]: { handler: async (req, ctx) => {
        const principal = ctx.principal as PiRoamPrincipal | undefined;
        if (principal?.kind !== "person") return { kind: "error", status: 401 };
        return runtime.value.host.root(async (root) => {
          if (principal.person !== await things.owner({}, root)) return { kind: "error", status: 403 } as const;
          const session = req.params.session;
          if (checkValue(SessionId, session) !== undefined) return { kind: "error", status: 400 } as const;
          if (req.params.op === "stop") return { kind: "json", value: await (await root.get(SessionControl, { session: session as Static<typeof SessionId> })).stop({}, root) } as const;
          if (req.params.op !== "send") return { kind: "error", status: 404 } as const;
          const data = await req.json();
          if (checkValue(Send, data) !== undefined) return { kind: "error", status: 400 } as const;
          const { text, requestId, whenBusy } = data as Static<typeof Send>;
          if (whenBusy !== undefined && whenBusy !== "steer" && whenBusy !== "followUp") return { kind: "error", status: 400 } as const;
          await (await root.get(SessionControl, { session: session as Static<typeof SessionId> })).send({ text, requestId, whenBusy, author: { kind: "person", person: principal.person, name: principal.name } }, root);
          return { kind: "json", value: { sent: true } } as const;
        }, ctx);
      } },
      [`GET ${path}/sessions/:session/answers`]: { handler: async (req, ctx) => {
        const principal = ctx.principal as PiRoamPrincipal | undefined;
        if (principal?.kind !== "person") return { kind: "error", status: 401 };
        return runtime.value.host.root(async (root) => {
          if (principal.person !== await things.owner({}, root)) return { kind: "error", status: 403 } as const;
          const session = req.params.session;
          if (checkValue(SessionId, session) !== undefined) return { kind: "error", status: 400 } as const;
          const raw = req.query.get("entries") ?? "50";
          const entries = Number(raw);
          if (!/^\d+$/.test(raw) || !Number.isInteger(entries) || entries < 1 || entries > 100) return { kind: "error", status: 400 } as const;
          return { kind: "json", value: await (await root.get(SessionControl, { session: session as Static<typeof SessionId> })).answer({ entries }, root) } as const;
        }, ctx);
      } },
    } });
  });
});
