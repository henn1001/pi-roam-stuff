import { arr, bool, int, method, nul, obj, plugin, Session, SessionId, str, unknown } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
export const Inspect = plugin("henn1001.context-reset-test-inspect").remote("inspect", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		read: method(undefined, unknown()),
		create: method(undefined, str()),
		conversation: method(obj({ conversation: ConversationKey }), unknown()),
		legacyReset: method(obj({ note: str() }), nul()),
		hold: method(undefined, nul()),
		holding: method(undefined, bool()),
		receipts: method(obj({ ids: arr(int({ min: 1 })) }), unknown()),
		requests: method(undefined, unknown()),
		effective: method(undefined, unknown()),
		keepAndAbort: method(undefined, nul()),
		compactSmall: method(undefined, nul()),
	},
	ticks: {
		configure: {
			gives: [
				"read",
				"create",
				"conversation",
				"legacyReset",
				"hold",
				"holding",
				"receipts",
				"requests",
				"effective",
				"keepAndAbort",
				"compactSmall",
			],
		},
	},
});
