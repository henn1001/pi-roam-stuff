import { defineFacet, obj, str } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { contextReset } from "./plugin.ts";
import { DEFAULT_NOTE, ResetSettings } from "./settings.ts";

/** The note stored for one settings thing. */
const SettingsValue = contextReset.thingValue(ResetSettings, "value", {
	version: 1,
	schema: obj({ note: str({ max: 100_000 }) }),
	empty: { note: DEFAULT_NOTE },
});

export default defineFacet((host) => {
	thingServer(host, ResetSettings, {
		values: [SettingsValue],
		implement: ({ thing, self }) => {
			const settings = SettingsValue.at(self, thing);
			return {
				note: () => self.derive([settings.value], ([value]) => value.note),
				set: async ({ note }, ctx) => {
					await settings.update((value) => ({ ...value, note }), ctx);
					return null;
				},
			};
		},
		making: async ({ thing, input }, ctx) => {
			await SettingsValue.start(thing, { note: input.note ?? DEFAULT_NOTE }, ctx);
		},
	});
});
