import { admin, editor, method, obj, opt, str, viewer } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { contextReset } from "./plugin.ts";

/** The note seeded at Global when the plugin is first enabled. */
export const DEFAULT_NOTE =
	"This conversation’s context was reset. Earlier messages remain available through the conversation history search and read tools. Consult them when needed.";

const Note = str({ max: 100_000 });

/** A place's reset note. A nearer setting replaces the one above it. */
export const ResetSettings = contextReset.thing("settings", {
	version: 1,
	make: { atLeast: { people: editor, agents: admin } },
	override: true,
	state: { note: Note },
	methods: { set: method(obj({ note: Note })) },
	ticks: {
		read: { label: messages.message("readSettings"), gives: ["note"], atLeast: viewer },
		edit: {
			label: messages.message("editSettings"),
			gives: ["read", "set"],
			atLeast: { people: editor, agents: admin },
		},
	},
	input: obj({ note: opt(Note) }),
	seed: { name: "Context reset", input: {} },
});
