import type { Vault } from 'obsidian';
import {
	ACCOUNTS_FILE,
	ACCOUNTS_TEMPLATE,
	MAIN_FILE,
	MAIN_TEMPLATE,
	accountUse,
	openAccounts,
	openedAccounts,
	type OpenAccount,
} from './ledger';

/** Accounts opened in the ledger's accounts file, for suggestions. Empty until the file exists. */
export async function readOpenAccounts(vault: Vault, folder: string): Promise<OpenAccount[]> {
	const path = `${folder}/${ACCOUNTS_FILE}`;
	if (!(await vault.adapter.exists(path))) return [];
	return openedAccounts(await vault.adapter.read(path));
}

/** Creates the ledger folder and its base files, if they are missing. */
export async function ensureLedger(vault: Vault, folder: string): Promise<void> {
	const { adapter } = vault;
	if (!(await adapter.exists(folder))) {
		await adapter.mkdir(folder);
	}
	const files: [string, string][] = [
		[MAIN_FILE, MAIN_TEMPLATE],
		[ACCOUNTS_FILE, ACCOUNTS_TEMPLATE],
	];
	for (const [name, template] of files) {
		const path = `${folder}/${name}`;
		if (!(await adapter.exists(path))) {
			await adapter.write(path, template);
		}
	}
}

/**
 * Makes sure every account used in a note's ledger fences is opened on or before its first use.
 * Does nothing when the note has no transactions, so the ledger is only created once a block exists.
 */
export async function syncNote(vault: Vault, folder: string, noteText: string): Promise<void> {
	const usage = accountUse(noteText);
	if (usage.size === 0) return;

	await ensureLedger(vault, folder);
	const path = `${folder}/${ACCOUNTS_FILE}`;
	const next = openAccounts(await vault.adapter.read(path), usage);
	if (next !== null) {
		await vault.adapter.write(path, next);
	}
}
