import { arr, method, nul, obj, Server, SessionId, str } from "@earendil-works/pi-roam/v1";
import { appLauncher } from "./plugin.ts";

/** An owner-only launcher for one session. Entries are selected by id, never supplied by the page. */
export const Launcher = appLauncher.remote("launcher", {
	version: 1,
	params: { session: SessionId },
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		list: method(undefined, arr(obj({ id: str(), label: str() }))),
		launch: method(obj({ id: str() }), nul()),
	},
});
