import { App, PluginSettingTab, Setting } from 'obsidian';
import { DEFAULT_LEDGER_FOLDER } from './ledger';
import type BeancountRegisterPlugin from './main';

export interface BeancountRegisterSettings {
	/** Vault folder that holds the ledger files, relative to the vault root. */
	ledgerFolder: string;
}

export const DEFAULT_SETTINGS: BeancountRegisterSettings = {
	ledgerFolder: DEFAULT_LEDGER_FOLDER,
};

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
	}
}
