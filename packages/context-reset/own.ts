import { method, obj, oneOf, Session, SessionId } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { contextReset } from "./plugin.ts";

/** A reset of the explicit conversation in one session, available to that session's Configure holders. */
export const ContextReset = contextReset.remote("reset", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: { reset: method(obj({ conversation: ConversationKey }), oneOf("placed", "pending")) },
	ticks: { configure: { gives: ["reset"] } },
});
