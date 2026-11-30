import { EditorState, Extension, Range, StateField } from '@codemirror/state';
import { Decoration, DecorationSet, EditorView, WidgetType } from '@codemirror/view';
import { findLedgerFences } from './fences';
import { parseBlock } from './parse';
import { renderRegister } from './render';

class RegisterWidget extends WidgetType {
	constructor(
		readonly source: string,
		readonly from: number
	) {
		super();
	}

	eq(other: RegisterWidget): boolean {
		return other.source === this.source && other.from === this.from;
	}

	toDOM(view: EditorView): HTMLElement {
		const el = document.createElement('div');
		el.className = 'bc-live-register';
		renderRegister(parseBlock(this.source), el);
		// Clicking the table moves the cursor into the fence, which shows the source.
		el.addEventListener('mousedown', (event) => {
			event.preventDefault();
			view.dispatch({ selection: { anchor: this.from } });
		});
		return el;
	}

	ignoreEvent(): boolean {
		return true;
	}
}

/**
 * Each ledger fence becomes its register table, except where the selection
 * touches it: then the source is shown so it can be edited.
 */
export function buildDecorations(state: EditorState, isLivePreview: (state: EditorState) => boolean): DecorationSet {
	if (!isLivePreview(state)) return Decoration.none;
	const { doc } = state;
	const lines = doc.toString().split('\n');
	const ranges: Range<Decoration>[] = [];
	for (const fence of findLedgerFences(lines)) {
		const from = doc.line(fence.openLine + 1).from;
		const to = doc.line(fence.closeLine + 1).to;
		const editing = state.selection.ranges.some((range) => range.from <= to && range.to >= from);
		if (editing) continue;
		ranges.push(
			Decoration.replace({
				widget: new RegisterWidget(fence.body.join('\n'), from),
				block: true,
			}).range(from, to)
		);
	}
	return Decoration.set(ranges, true);
}

/**
 * Editor extension for Live Preview. `isLivePreview` is injected so the
 * extension stays testable without Obsidian; the plugin passes
 * `editorLivePreviewField`.
 */
export function ledgerRegisterExtension(isLivePreview: (state: EditorState) => boolean): Extension {
	const field = StateField.define<DecorationSet>({
		create: (state) => buildDecorations(state, isLivePreview),
		update: (value, tr) => (tr.docChanged || tr.selection ? buildDecorations(tr.state, isLivePreview) : value),
		provide: (f) => EditorView.decorations.from(f),
	});
	return field;
}
