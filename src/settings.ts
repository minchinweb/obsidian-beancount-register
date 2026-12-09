import { App, PluginSettingTab, Setting } from 'obsidian';
import { DEFAULT_LEDGER_FOLDER } from './ledger';
import type BeancountRegisterPlugin from './main';

export interface BeancountRegisterSettings {
	/** Vault folder that holds the ledger files, relative to the vault root. */
	ledgerFolder: string;
	/** Open `.beancount` and `.bean` files as a highlighted code block. Applies after a restart. */
	ledgerFileView: boolean;
}

export const DEFAULT_SETTINGS: BeancountRegisterSettings = {
	ledgerFolder: DEFAULT_LEDGER_FOLDER,
	ledgerFileView: true,
};

/** Plugin id of thomaszdxsn's Beancount plugin, which also handles `.beancount` files. */
export const OTHER_BEANCOUNT_PLUGIN_ID = 'beancount';

/**
 * Whether the other Beancount plugin is installed. Obsidian keeps the installed plugins on
 * `app.plugins`, which its typings do not declare, so the lookup goes through a cast.
 */
export function otherBeancountInstalled(app: App): boolean {
	const plugins = (app as unknown as { plugins?: { manifests?: Record<string, unknown> } }).plugins;
	return Boolean(plugins?.manifests?.[OTHER_BEANCOUNT_PLUGIN_ID]);
}

export class BeancountRegisterSettingTab extends PluginSettingTab {
	constructor(app: App, private plugin: BeancountRegisterPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName('Ledger folder')
			.setDesc('Vault folder that holds the ledger files, relative to the vault root.')
			.addText((text) =>
				text
					.setPlaceholder(DEFAULT_SETTINGS.ledgerFolder)
					.setValue(this.plugin.settings.ledgerFolder)
					.onChange(async (value) => {
						this.plugin.settings.ledgerFolder = value.trim();
						await this.plugin.saveSettings();
					})
			);

		new Setting(containerEl)
			.setName('Base ledger files')
			.setDesc('Create the ledger folder with main.beancount and accounts.beancount. Files that already exist are left alone.')
			.addButton((button) =>
				button.setButtonText('Create').onClick(() => this.plugin.createLedgerFiles())
			);

		new Setting(containerEl)
			.setName('Sync accounts')
			.setDesc('Open each account and currency used in your notes in the ledger files, dated at its first use.')
			.addButton((button) =>
				button.setButtonText('Sync').onClick(() => this.plugin.syncAllNotes())
			);

		const otherInstalled = otherBeancountInstalled(this.app);
		const otherNote = otherInstalled
			? ' Off by default because the Beancount plugin by thomaszdxsn is installed; it also opens these files.'
			: '';
		new Setting(containerEl)
			.setName('Show ledger files as code')
			.setDesc(`Open .beancount and .bean files as a syntax-highlighted block. Takes effect after you restart Obsidian.${otherNote}`)
			.addToggle((toggle) =>
				toggle.setValue(this.plugin.settings.ledgerFileView).onChange(async (value) => {
					this.plugin.settings.ledgerFileView = value;
					await this.plugin.saveSettings();
				})
			);
	}
}
