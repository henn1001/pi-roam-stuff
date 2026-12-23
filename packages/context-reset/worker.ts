import { defineFacet, forbidden, invalid, until, withTicks } from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { admitBySessionAccess, ResetEntry } from "@earendil-works/pi-roam/v1/worker";
import {
	type HeldThing,
	HeldThings,
	SessionHarness,
	SessionSettings,
	thingHarness,
} from "@earendil-works/pi-roam/v1/worker/harness";
import { ContextReset } from "./own.ts";
import { ResetSettings } from "./settings.ts";

export default defineFacet((host, self) => {
	thingHarness(self, ResetSettings, () => ({}));
	host.serve(
		ContextReset,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const settings = self.registry(SessionSettings);
			const holding = self.registry(HeldThings);
			return {
				reset: async ({ conversation }, ctx) => {
					if (ctx.principal?.kind !== "person" || ctx.principal.signIn === undefined)
						throw forbidden("context-reset: only a signed-in person can reset context");
					const open = await until(harness, (value) => value !== undefined, ctx);
					if (!open || open.closing) throw invalid("args", "context-reset: session harness is closing");
					const target = await open.durable.conversation(conversationId(conversation), ctx);
					if (!target) throw invalid("args", "context-reset: conversation not found in session");
					const current = settings.value;
					if (!current?.known || current.ended || current.main !== conversation)
						throw invalid("args", "context-reset: target is not the session's main conversation");
					const held = await until(holding, (value) => value !== undefined, ctx);
					const nearest = held?.things.get(ResetSettings.name)?.at(-1) as
						| HeldThing<typeof ResetSettings>
						| undefined;
					if (!nearest) throw invalid("args", "context-reset: reset message is unavailable");
					await until(nearest.ref.state, (state) => state.kind !== "loading", ctx);
					const readable = nearest.ref.state.value.kind === "live" ? withTicks(nearest.ref, "read") : undefined;
					if (!readable) throw invalid("args", "context-reset: reset message is unavailable");
					const note = await until(readable.note, () => true, ctx);
					if (holding.value?.things.get(ResetSettings.name)?.at(-1)?.thing !== nearest.thing)
						throw invalid("args", "context-reset: reset message changed while resolving");
					// This is the write Conversation.reset makes; submit retains its own receipt.
					const submission = await target.submit(
						{
							type: "write",
							entry: {
								kind: ResetEntry.kind,
								head: "self",
								model: [{ role: "user", content: note, timestamp: Date.now() }],
							},
						},
						ctx,
					);
					// Admission succeeded even if the status read fails; never invite an automatic retry.
					const status = await submission.status(ctx).catch(() => undefined);
					if (status?.status === "unanswered") throw invalid("args", "context-reset: reset was not placed");
					return status?.status === "done" ? "placed" : "pending";
				},
			};
		},
		{ admit: admitBySessionAccess(ContextReset) },
	);
});
