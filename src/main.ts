import { Plugin, editorLivePreviewField } from 'obsidian';
import { ledgerRegisterExtension } from './live-preview';
import { parseBlock } from './parse';
import { renderRegister } from './render';

export default class BeancountRegisterPlugin extends Plugin {
	async onload(): Promise<void> {
		// Reading view: Obsidian hands each fence body to the processor.
		// `bean` and `beancount` are both accepted.
		for (const language of ['beancount', 'bean']) {
			this.registerMarkdownCodeBlockProcessor(language, (source, el) => {
				renderRegister(parseBlock(source), el);
			});
		}

		// Live Preview: the same tables, drawn in the editor.
		this.registerEditorExtension(
			ledgerRegisterExtension((state) => state.field(editorLivePreviewField, false) ?? false)
		);
	}
}
