import { Notice, Plugin, TFile, editorLivePreviewField } from 'obsidian';
import { ledgerRegisterExtension } from './live-preview';
import { normalizeFolder } from './ledger';
import { ensureLedger, readOpenAccounts, syncNote } from './ledger-sync';
import { parseBlock } from './parse';
import { renderRegister } from './render';
import { BeancountRegisterSettingTab, BeancountRegisterSettings, DEFAULT_SETTINGS } from './settings';
import { planInsertion } from './transaction';
import { TransactionModal } from './transaction-modal';

export default class BeancountRegisterPlugin extends Plugin {
	settings: BeancountRegisterSettings = DEFAULT_SETTINGS;
	// Ledger syncs run one at a time, so two saves cannot overwrite each other's accounts file.
	private syncQueue: Promise<void> = Promise.resolve();

	async loadSettings(): Promise<void> {
		this.settings = { ...DEFAULT_SETTINGS, ...(await this.loadData()) };
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	private enqueueSync(task: () => Promise<void>): void {
		this.syncQueue = this.syncQueue
			.then(task)
			.catch((error: unknown) => console.error('Beancount Register: ledger sync failed', error));
	}

	/** Creates the ledger folder and base files now, leaving any that exist alone. */
	createLedgerFiles(): void {
		this.enqueueSync(async () => {
			const folder = normalizeFolder(this.settings.ledgerFolder);
			await ensureLedger(this.app.vault, folder);
			new Notice(`Ledger files are in ${folder}.`);
		});
	}

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new BeancountRegisterSettingTab(this.app, this));

		// Saving a note opens any account it uses for the first time, and moves an open date back if needed.
		this.registerEvent(
			this.app.vault.on('modify', (file) => {
				if (!(file instanceof TFile) || file.extension !== 'md') return;
				this.enqueueSync(async () => {
					const folder = normalizeFolder(this.settings.ledgerFolder);
					await syncNote(this.app.vault, folder, await this.app.vault.read(file));
				});
			})
		);

		// Adds a transaction to the ledger block at the cursor, or the note's last block, or a new block.
		this.addCommand({
			id: 'add-transaction',
			name: 'Add transaction',
			editorCallback: async (editor) => {
				const folder = normalizeFolder(this.settings.ledgerFolder);
				const accounts = await readOpenAccounts(this.app.vault, folder);
				const cursorLine = editor.getCursor().line;
				new TransactionModal(this.app, accounts, (transaction) => {
					const insertion = planInsertion(editor.getValue(), cursorLine, transaction);
					editor.replaceRange(insertion.text, { line: insertion.line, ch: insertion.ch });
				}).open();
			},
		});

		// For notes written before the sync existed.
		this.addCommand({
			id: 'sync-ledger-accounts',
			name: 'Sync ledger accounts',
			callback: () =>
				this.enqueueSync(async () => {
					const folder = normalizeFolder(this.settings.ledgerFolder);
					for (const file of this.app.vault.getMarkdownFiles()) {
						await syncNote(this.app.vault, folder, await this.app.vault.read(file));
					}
					new Notice('Ledger accounts synced.');
				}),
		});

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
