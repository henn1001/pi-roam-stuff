// The maker of the plugin's names: each is `henn1001.session-automation.<short>`. A module of its own that imports nothing of
// the plugin's, so every file declaring a name imports it without a cycle.

import { plugin } from "@earendil-works/pi-roam/v1";

/** The maker of the plugin's names. */
export const automationPlugin = plugin("henn1001.session-automation");
