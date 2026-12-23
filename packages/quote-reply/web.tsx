import { Button, Composer } from "@earendil-works/elanor-react";
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { ReplyIcon } from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, composerPart } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** A snapshot is valid only while its answer remains in this composer's transcript. */
type Excerpt = { range: Range; text: string; raw: string; anchor: DOMRect; viewport: DOMRect };

function sourceScroller(host: HTMLElement, conversation: string, range: Range): HTMLElement | undefined {
	const element = (node: Node) => (node instanceof Element ? node : node.parentElement);
	const start = element(range.startContainer)?.closest("[data-transcript-markdown]");
	const end = element(range.endContainer)?.closest("[data-transcript-markdown]");
	if (
		!host.isConnected ||
		!start ||
		start !== end ||
		!start.isConnected ||
		!start.closest('[data-transcript-answer="final"]')
	)
		return;
	const transcript = start.closest("[data-transcript]");
	const drop = host.closest("[data-attach-drop]");
	if (
		!drop ||
		transcript?.getAttribute("data-transcript") !== conversation ||
		transcript.closest("[data-attach-drop]") !== drop
	)
		return;
	return start.closest<HTMLElement>("[data-transcript-scroller]") ?? undefined;
}

/** The scroller clips the answer before the browser window does. Keep the action on the visible portion. */
function visiblePlacement(scroller: HTMLElement, range: Range): Pick<Excerpt, "anchor" | "viewport"> | undefined {
	const bounds = scroller.getBoundingClientRect();
	const left = Math.max(bounds.left + scroller.clientLeft, 0);
	const top = Math.max(bounds.top + scroller.clientTop, 0);
	const right = Math.min(bounds.left + scroller.clientLeft + scroller.clientWidth, window.innerWidth);
	const bottom = Math.min(bounds.top + scroller.clientTop + scroller.clientHeight, window.innerHeight);
	const selected = range.getBoundingClientRect();
	const x = Math.max(left, selected.left);
	const y = Math.max(top, selected.top);
	const width = Math.min(right, selected.right) - x;
	const height = Math.min(bottom, selected.bottom) - y;
	if (width <= 0 || height <= 0) return;
	return { anchor: new DOMRect(x, y, width, height), viewport: new DOMRect(left, top, right - left, bottom - top) };
}

/** Read selected rendered text from a detached copy. Pi Roam's formula contains both MathML and a visible KaTeX branch. */
function visibleText(range: Range): string {
	const fragment = range.cloneContents();
	let text = "";
	const block = /^(P|DIV|LI|PRE|H[1-6]|BLOCKQUOTE)$/;
	const visit = (node: Node) => {
		if (node.nodeType === Node.TEXT_NODE) {
			text += node.textContent ?? "";
			return;
		}
		if (!(node instanceof Element) && !(node instanceof DocumentFragment)) return;
		if (node instanceof Element) {
			if (node.matches("math, script, style, svg")) return;
			if (node.hasAttribute("data-tex")) {
				const visual = node.querySelector('[aria-hidden="true"]');
				if (visual) visit(visual);
				return;
			}
			if (node.tagName === "BR") {
				text += "\n";
				return;
			}
			if (block.test(node.tagName) && text && !text.endsWith("\n\n")) text += text.endsWith("\n") ? "\n" : "\n\n";
		}
		for (const child of node.childNodes) visit(child);
		if (node instanceof Element && block.test(node.tagName) && text && !text.endsWith("\n\n"))
			text += text.endsWith("\n") ? "\n" : "\n\n";
	};
	visit(fragment);
	return text.replace(/^\n+|\n+$/g, "");
}

function QuoteSelection({ where }: ComposerButtonProps) {
	const host = useRef<HTMLSpanElement>(null);
	const button = useRef<HTMLButtonElement>(null);
	const [excerpt, setExcerpt] = useState<Excerpt>();
	const actions = Composer.useActions();
	// biome-ignore lint/correctness/useExhaustiveDependencies: Track location fields rather than the location object.
	useEffect(() => {
		const update = () => {
			const element = host.current;
			const { session, conversation } = where;
			if (!element || !session || !conversation) return setExcerpt(undefined);
			const selection = window.getSelection();
			if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) {
				if (document.activeElement !== button.current) return setExcerpt(undefined);
				// Keyboard focus can collapse the DOM selection. Keep the snapshot only while it is still visible.
				return setExcerpt((previous) => {
					if (!previous) return;
					const scroller = sourceScroller(element, conversation, previous.range);
					const placement = scroller && visiblePlacement(scroller, previous.range);
					return placement && { ...previous, ...placement };
				});
			}
			const range = selection.getRangeAt(0);
			const scroller = sourceScroller(element, conversation, range);
			const placement = scroller && visiblePlacement(scroller, range);
			if (!placement) return setExcerpt(undefined);
			const text = visibleText(range);
			if (!text.trim()) return setExcerpt(undefined);
			setExcerpt({ range: range.cloneRange(), text, raw: range.toString(), ...placement });
		};
		document.addEventListener("selectionchange", update);
		window.addEventListener("scroll", update, true);
		window.addEventListener("resize", update);
		return () => {
			document.removeEventListener("selectionchange", update);
			window.removeEventListener("scroll", update, true);
			window.removeEventListener("resize", update);
		};
	}, [where.session, where.conversation]);
	useLayoutEffect(() => {
		const element = button.current;
		if (!excerpt || !element) return;
		const { anchor, viewport } = excerpt;
		const inset = 4;
		const gap = 8;
		const leftLimit = viewport.left + inset;
		const topLimit = viewport.top + inset;
		const rightLimit = viewport.right - element.offsetWidth - inset;
		const bottomLimit = viewport.bottom - element.offsetHeight - inset;
		element.style.visibility = rightLimit < leftLimit || bottomLimit < topLimit ? "hidden" : "";
		const above = anchor.top - element.offsetHeight - gap;
		const top = above >= topLimit ? above : anchor.bottom + gap;
		element.style.top = `${Math.max(topLimit, Math.min(bottomLimit, top))}px`;
		element.style.left = `${Math.max(leftLimit, Math.min(rightLimit, anchor.left))}px`;
	}, [excerpt]);

	return (
		<span ref={host}>
			{excerpt &&
				createPortal(
					<Button
						ref={button}
						hierarchy="primary"
						iconStart={<ReplyIcon />}
						data-quote-selection=""
						style={{ position: "fixed", zIndex: 1000, boxShadow: "var(--semantic-shadow-popup)" }}
						onMouseDown={(event) => event.preventDefault()}
						onKeyDown={(event) => {
							if (event.key === "Escape") setExcerpt(undefined);
						}}
						onBlur={() => setExcerpt(undefined)}
						onClick={() => {
							if (
								!host.current ||
								!where.conversation ||
								!sourceScroller(host.current, where.conversation, excerpt.range) ||
								excerpt.range.toString() !== excerpt.raw
							)
								return setExcerpt(undefined);
							const quote = `${excerpt.text
								.split("\n")
								.map((line) => `> ${line.replace(/[\\`*_{}[\]()#+.!|>~-]/g, "\\$&")}`)
								.join("\n")}\n\n`;
							if (actions.insert(quote, { at: "end", startLine: true })) actions.focus({ at: "end" });
							setExcerpt(undefined);
						}}
					>
						Quote selection
					</Button>,
					document.body,
				)}
		</span>
	);
}

export default defineFacet((_host, self) => {
	composerPart(self, { slot: "below", part: "henn1001.quote-reply.selection", component: QuoteSelection });
});
