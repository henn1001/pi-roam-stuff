import { int, method, obj, plugin, Session, SessionId } from "@earendil-works/pi-roam/v1";
import { ConversationKey } from "@earendil-works/pi-roam/v1/harness";

export const gatePlugin = plugin("henn1001.workflow-test-gate");
export const Gate = gatePlugin.remote("gate", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		advanceIdleClock: method(obj({ ms: int({ min: 0 }) })),
		blockAfterAnswer: method(obj({})),
		pid: method(obj({}), int({ min: 1 })),
		pendingInputs: method(obj({}), int({ min: 0 })),
		blockOutside: method(obj({ root: ConversationKey })),
		omitMarker: method(obj({ conversation: ConversationKey })),
		wait: method(obj({})),
		unblock: method(obj({})),
		createConversation: method(obj({}), ConversationKey),
	},
});
