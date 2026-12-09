import { Notice, Plugin, TFile, editorLivePreviewField } from 'obsidian';
import { ledgerRegisterExtension } from './live-preview';
import { normalizeFolder } from './ledger';
import { LedgerFileView, VIEW_TYPE_LEDGER_FILE } from './ledger-file-view';
import { ensureLedger, readLedgerNames, syncNote } from './ledger-sync';
import { parseBlock } from './parse';
import { renderRegister } from './render';
import {
	BeancountRegisterSettingTab,
	BeancountRegisterSettings,
	DEFAULT_SETTINGS,
	otherBeancountInstalled,
} from './settings';
import { planInsertion } from './transaction';
import { TransactionModal } from './transaction-modal';

export default class BeancountRegisterPlugin extends Plugin {
	settings: BeancountRegisterSettings = DEFAULT_SETTINGS;
	// Ledger syncs run one at a time, so two saves cannot overwrite each other's accounts file.
	private syncQueue: Promise<void> = Promise.resolve();
	// Set from the moment a sync of every note is asked for, so a second request can be refused.
	private syncRunning = false;

	async loadSettings(): Promise<void> {
		const saved = await this.loadData();
		this.settings = { ...DEFAULT_SETTINGS, ...saved };
		// First run only: the code view defaults to off when the other Beancount plugin is installed.
		if (saved?.ledgerFileView === undefined) {
			this.settings.ledgerFileView = !otherBeancountInstalled(this.app);
			await this.saveSettings();
		}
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

	/** Opens the accounts and currencies used in every note. For notes written before the sync existed. */
	syncAllNotes(): void {
		if (this.syncRunning) {
			new Notice('Ledger sync is already running.');
			return;
		}
		this.syncRunning = true;
		this.enqueueSync(async () => {
			try {
				const folder = normalizeFolder(this.settings.ledgerFolder);
				const files = this.app.vault.getMarkdownFiles();
				const progress = new Notice('Syncing ledger accounts…', 0);
				let changed = 0;
				try {
					for (const [index, file] of files.entries()) {
						progress.setMessage(`Syncing ledger accounts: note ${index + 1} of ${files.length}`);
						if (await syncNote(this.app.vault, folder, await this.app.vault.read(file))) changed += 1;
					}
				} finally {
					progress.hide();
				}
				new Notice(`Ledger accounts synced: ${files.length} notes checked, ${changed} changed the accounts file.`);
			} finally {
				this.syncRunning = false;
			}
		});
	}

	async onload(): Promise<void> {
		await this.loadSettings();
		this.addSettingTab(new BeancountRegisterSettingTab(this.app, this));

		// Ledger files open as one block of text, not as markdown. Obsidian cannot unregister an
		// extension, so the setting only applies from the next start.
		if (this.settings.ledgerFileView) {
			this.registerView(VIEW_TYPE_LEDGER_FILE, (leaf) => new LedgerFileView(leaf));
			this.registerExtensions(['beancount', 'bean'], VIEW_TYPE_LEDGER_FILE);
		}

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
				const names = await readLedgerNames(this.app.vault, folder);
				const cursorLine = editor.getCursor().line;
				new TransactionModal(this.app, names, (transaction) => {
					const insertion = planInsertion(editor.getValue(), cursorLine, transaction);
					editor.replaceRange(insertion.text, { line: insertion.line, ch: insertion.ch });
				}).open();
			},
		});

		// For notes written before the sync existed.
		this.addCommand({
			id: 'sync-ledger-accounts',
			name: 'Sync ledger accounts',
			callback: () => this.syncAllNotes(),
		});

		this.addCommand({
			id: 'create-ledger-files',
			name: 'Create base ledger files',
			callback: () => this.createLedgerFiles(),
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
