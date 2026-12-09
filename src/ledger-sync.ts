import type { Vault } from 'obsidian';
import {
	ACCOUNTS_FILE,
	ACCOUNTS_TEMPLATE,
	MAIN_FILE,
	MAIN_TEMPLATE,
	accountUse,
	currencyUse,
	knownCurrencies,
	openAccounts,
	openCommodities,
	openedAccounts,
	type OpenAccount,
} from './ledger';

/** What the ledger declares, for suggestions. Empty until the accounts file exists. */
export interface LedgerNames {
	accounts: OpenAccount[];
	currencies: string[];
}

export async function readLedgerNames(vault: Vault, folder: string): Promise<LedgerNames> {
	const path = `${folder}/${ACCOUNTS_FILE}`;
	if (!(await vault.adapter.exists(path))) return { accounts: [], currencies: [] };
	const text = await vault.adapter.read(path);
	return { accounts: openedAccounts(text), currencies: knownCurrencies(text) };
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
 * Makes sure every account used in a note's ledger fences is opened on or before its first use, and
 * every currency has a `commodity` line on or before its first use.
 * Does nothing when the note has no transactions, so the ledger is only created once a block exists.
 * Returns whether the accounts file changed.
 */
export async function syncNote(vault: Vault, folder: string, noteText: string): Promise<boolean> {
	const usage = accountUse(noteText);
	const currencies = currencyUse(noteText);
	if (usage.size === 0 && currencies.size === 0) return false;

	await ensureLedger(vault, folder);
	const path = `${folder}/${ACCOUNTS_FILE}`;
	const text = await vault.adapter.read(path);
	const withAccounts = openAccounts(text, usage) ?? text;
	const next = openCommodities(withAccounts, currencies) ?? withAccounts;
	if (next === text) return false;
	await vault.adapter.write(path, next);
	return true;
}
