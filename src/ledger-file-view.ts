import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { EditorState, type Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { TextFileView } from 'obsidian';
import { ledgerHighlight } from './ledger-language';

/** View type for `.beancount` and `.bean` files. */
export const VIEW_TYPE_LEDGER_FILE = 'beancount-ledger-file';

/**
 * Shows a ledger file in a CodeMirror editor with Beancount highlighting.
 * Obsidian handles loading, saving and autosave; this view hands it the editor's text.
 */
export class LedgerFileView extends TextFileView {
	private editor!: EditorView;
	private extensions!: Extension[];

	getViewType(): string {
		return VIEW_TYPE_LEDGER_FILE;
	}

	getDisplayText(): string {
		return this.file?.name ?? 'Ledger file';
	}

	async onOpen(): Promise<void> {
		this.contentEl.empty();
		this.contentEl.addClass('bc-ledger-file-view');
		this.extensions = [
			history(),
			keymap.of([...defaultKeymap, ...historyKeymap]),
			ledgerHighlight,
			EditorState.tabSize.of(4),
			EditorView.updateListener.of((update) => {
				if (update.docChanged) this.requestSave();
			}),
		];
		this.editor = new EditorView({
			state: EditorState.create({ doc: '', extensions: this.extensions }),
			parent: this.contentEl,
		});
	}

	getViewData(): string {
		return this.editor.state.doc.toString();
	}

	/** Replaces the document. A new state also clears undo history, which belongs to the old text. */
	setViewData(data: string, _clear: boolean): void {
		this.editor.setState(EditorState.create({ doc: data, extensions: this.extensions }));
	}

	clear(): void {
		this.setViewData('', true);
	}

	async onClose(): Promise<void> {
		this.editor?.destroy();
	}
}
