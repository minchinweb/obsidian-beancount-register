import { RangeSetBuilder, type Extension } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { tokenizeLine, type TokenKind } from './lexer';

// Colours come from decorations, not a CodeMirror language. Obsidian provides its own CodeMirror
// packages to plugins, and decorations need only the view and state packages that live preview uses.

/** One coloured token, as offsets into the document. */
export interface TokenMark {
	from: number;
	to: number;
	kind: Exclude<TokenKind, 'text'>;
}

/** The coloured tokens of one line. `lineStart` is the document offset of the line's first character. */
export function markLine(line: string, lineStart: number): TokenMark[] {
	const marks: TokenMark[] = [];
	for (const span of tokenizeLine(line)) {
		if (span.kind === 'text') continue;
		marks.push({ from: lineStart + span.from, to: lineStart + span.to, kind: span.kind });
	}
	return marks;
}

/** Decorations for the lines the editor is showing. Only those lines are lexed. */
function buildDecorations(view: EditorView): DecorationSet {
	const { doc } = view.state;
	const builder = new RangeSetBuilder<Decoration>();
	for (const range of view.visibleRanges) {
		const last = doc.lineAt(range.to).number;
		for (let number = doc.lineAt(range.from).number; number <= last; number++) {
			const line = doc.line(number);
			for (const mark of markLine(line.text, line.from)) {
				builder.add(mark.from, mark.to, Decoration.mark({ class: `bc-tok-${mark.kind}` }));
			}
		}
	}
	return builder.finish();
}

const ledgerMarks = ViewPlugin.fromClass(
	class {
		decorations: DecorationSet;

		constructor(view: EditorView) {
			this.decorations = buildDecorations(view);
		}

		update(update: ViewUpdate): void {
			if (update.docChanged || update.viewportChanged) {
				this.decorations = buildDecorations(update.view);
			}
		}
	},
	{ decorations: (plugin) => plugin.decorations }
);

/** Colours the Beancount tokens of an editor. Their colours come from the `bc-tok-*` rules in styles.css. */
export const ledgerHighlight: Extension = ledgerMarks;
