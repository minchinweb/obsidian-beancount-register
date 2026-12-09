import { findLedgerFences } from './fences';
import { parseBlock } from './parse';

// Pure logic only: no Obsidian imports, so the tests can load it.

export const DEFAULT_LEDGER_FOLDER = 'Ledger';
export const ACCOUNTS_FILE = 'accounts.beancount';
export const MAIN_FILE = 'main.beancount';
/** The five root accounts every ledger starts from, whether or not they are opened. */
export const ROOT_ACCOUNTS = ['Assets', 'Liabilities', 'Equity', 'Income', 'Expenses'];

export const ACCOUNTS_TEMPLATE = `; Chart of accounts. Each account is opened here the first time a register uses it.
`;

export const MAIN_TEMPLATE = `; Entry point for the ledger. Tools such as bean-check read this file.
option "title" "Ledger"

include "${ACCOUNTS_FILE}"
`;

/** Trims a folder setting to a vault-relative path with no leading or trailing slashes. */
export function normalizeFolder(value: string): string {
	return value.trim().replace(/^[\\/]+|[\\/]+$/g, '') || DEFAULT_LEDGER_FOLDER;
}

/** How a note uses one account: its earliest transaction date and every currency posted to it. */
export interface AccountUse {
	/** YYYY-MM-DD */
	date: string;
	/** Sorted, without duplicates. */
	currencies: string[];
}

/** Usage of each account in the ledger fences of a note. */
export function accountUse(text: string): Map<string, AccountUse> {
	const usage = new Map<string, AccountUse>();
	for (const fence of findLedgerFences(text.split(/\r?\n/))) {
		for (const transaction of parseBlock(fence.body.join('\n')).transactions) {
			for (const posting of transaction.postings) {
				let use = usage.get(posting.account);
				if (use === undefined) {
					use = { date: transaction.date, currencies: [] };
					usage.set(posting.account, use);
				}
				if (transaction.date < use.date) use.date = transaction.date;
				if (posting.currency && !use.currencies.includes(posting.currency)) {
					use.currencies.push(posting.currency);
					use.currencies.sort();
				}
			}
		}
	}
	return usage;
}

/** Earliest transaction date (YYYY-MM-DD) for each currency posted in the ledger fences of a note. */
export function currencyUse(text: string): Map<string, string> {
	const usage = new Map<string, string>();
	for (const fence of findLedgerFences(text.split(/\r?\n/))) {
		for (const transaction of parseBlock(fence.body.join('\n')).transactions) {
			for (const posting of transaction.postings) {
				if (!posting.currency) continue;
				const seen = usage.get(posting.currency);
				if (seen === undefined || transaction.date < seen) usage.set(posting.currency, transaction.date);
			}
		}
	}
	return usage;
}

// Groups: date, the space-padded "open" keyword, account, and the rest of the line (currencies, booking method, comments).
// The rest matches up to the newline, not with `.`, which would stop short of a CRLF line's carriage return.
const OPEN_RE = /^(\d{4}-\d{2}-\d{2})(\s+open\s+)(\S+)([^\n]*)$/;

// Groups: date, the space-padded "commodity" keyword, currency, and the rest of the line.
const COMMODITY_RE = /^(\d{4}-\d{2}-\d{2})(\s+commodity\s+)([A-Z][A-Z0-9'._-]*)([^\n]*)$/;

// The currency list of an open: a currency or comma-separated currencies, before any `;` comment.
const CURRENCY_LIST_RE = /(^|\s)([A-Z][A-Z0-9'._-]*(?:,[A-Z][A-Z0-9'._-]*)*)(?=\s|$)/;

/**
 * Adds any missing currencies to an open's currency list. An open with no list accepts every
 * currency, so it is left alone. Returns the rest of the line, unchanged when nothing is added.
 */
function withCurrencies(rest: string, currencies: readonly string[]): string {
	const commentAt = rest.indexOf(';');
	const code = commentAt === -1 ? rest : rest.slice(0, commentAt);
	const comment = commentAt === -1 ? '' : rest.slice(commentAt);

	const match = CURRENCY_LIST_RE.exec(code);
	if (!match) return rest;

	const current = match[2].split(',');
	const missing = currencies.filter((currency) => !current.includes(currency));
	if (missing.length === 0) return rest;

	const start = match.index + match[1].length;
	const list = [...current, ...missing].join(',');
	return code.slice(0, start) + list + code.slice(start + match[2].length) + comment;
}

/** An account with an `open` directive. Empty `currencies` means the account accepts any currency. */
export interface OpenAccount {
	account: string;
	/** YYYY-MM-DD */
	date: string;
	currencies: string[];
}

/** The currencies an open declares before any `;` comment. Empty when it declares none. */
function declaredCurrencies(rest: string): string[] {
	const commentAt = rest.indexOf(';');
	const code = commentAt === -1 ? rest : rest.slice(0, commentAt);
	const match = CURRENCY_LIST_RE.exec(code);
	return match ? match[2].split(',') : [];
}

/** Accounts that have an `open` directive in the accounts file, sorted by name. */
export function openedAccounts(accountsText: string): OpenAccount[] {
	const accounts = new Map<string, OpenAccount>();
	for (const line of accountsText.split('\n')) {
		const match = OPEN_RE.exec(line);
		if (match) {
			accounts.set(match[3], { account: match[3], date: match[1], currencies: declaredCurrencies(match[4]) });
		}
	}
	return [...accounts.values()].sort((a, b) => a.account.localeCompare(b.account));
}

/** Every currency the accounts file knows: declared by a `commodity` or listed on an `open`. Sorted. */
export function knownCurrencies(accountsText: string): string[] {
	const currencies = new Set<string>();
	for (const line of accountsText.split('\n')) {
		const commodity = COMMODITY_RE.exec(line);
		if (commodity) currencies.add(commodity[3]);
		const open = OPEN_RE.exec(line);
		if (open) declaredCurrencies(open[4]).forEach((currency) => currencies.add(currency));
	}
	return [...currencies].sort();
}

/**
 * Returns the accounts file with a `commodity` line for every currency used, dated at its first use;
 * a `commodity` dated after a use is moved back. Returns null when the file needs no change.
 */
export function openCommodities(accountsText: string, usage: ReadonlyMap<string, string>): string | null {
	const lines = accountsText.split('\n');
	const lineOf = new Map<string, number>();
	lines.forEach((line, index) => {
		const match = COMMODITY_RE.exec(line);
		if (match) lineOf.set(match[3], index);
	});

	const added: string[] = [];
	for (const [currency, date] of [...usage].sort(([a], [b]) => a.localeCompare(b))) {
		const index = lineOf.get(currency);
		if (index === undefined) {
			added.push(`${date} commodity ${currency}`);
			continue;
		}
		const match = COMMODITY_RE.exec(lines[index]);
		if (!match) continue;
		const earliest = match[1] > date ? date : match[1];
		lines[index] = `${earliest}${match[2]}${match[3]}${match[4]}`;
	}

	const edited = lines.join('\n');
	if (added.length === 0 && edited === accountsText) return null;
	if (added.length === 0) return edited;
	const separator = edited.trim() === '' ? '' : edited.replace(/\n*$/, '\n');
	return `${separator}${added.join('\n')}\n`;
}

/** Longest list the suggestion popup shows. */
export const MAX_SUGGESTIONS = 50;

function isSubsequence(haystack: string, needle: string): boolean {
	let i = 0;
	for (let h = 0; h < haystack.length && i < needle.length; h++) {
		if (haystack[h] === needle[i]) i += 1;
	}
	return i === needle.length;
}

/**
 * Names matching a query, best first: names starting with it, then names containing it, then names
 * it is a subsequence of (`exp:fd` finds `Expenses:Food`). Case-insensitive; each group keeps the
 * order it was given in.
 */
export function rankNames(names: readonly string[], query: string): string[] {
	const needle = query.trim().toLowerCase();
	if (needle === '') return names.slice(0, MAX_SUGGESTIONS);

	const prefix: string[] = [];
	const contains: string[] = [];
	const subsequence: string[] = [];
	for (const name of names) {
		const lower = name.toLowerCase();
		if (lower.startsWith(needle)) prefix.push(name);
		else if (lower.includes(needle)) contains.push(name);
		else if (isSubsequence(lower, needle)) subsequence.push(name);
	}
	return [...prefix, ...contains, ...subsequence].slice(0, MAX_SUGGESTIONS);
}

/**
 * Returns the accounts file with every used account opened on or before its first use, and
 * listing every currency used on it. A missing account gets a new `open`; an `open` dated after a
 * use is moved back. Returns null when the file needs no change.
 */
export function openAccounts(accountsText: string, usage: ReadonlyMap<string, AccountUse>): string | null {
	const lines = accountsText.split('\n');
	const openLineOf = new Map<string, number>();
	lines.forEach((line, index) => {
		const match = OPEN_RE.exec(line);
		if (match) openLineOf.set(match[3], index);
	});

	const added: string[] = [];
	for (const [account, use] of [...usage].sort(([a], [b]) => a.localeCompare(b))) {
		const index = openLineOf.get(account);
		if (index === undefined) {
			const currencies = use.currencies.length > 0 ? ` ${[...use.currencies].sort().join(',')}` : '';
			added.push(`${use.date} open ${account}${currencies}`);
			continue;
		}
		const match = OPEN_RE.exec(lines[index]);
		if (!match) continue;
		const date = match[1] > use.date ? use.date : match[1];
		const rest = withCurrencies(match[4], use.currencies);
		lines[index] = `${date}${match[2]}${match[3]}${rest}`;
	}

	const edited = lines.join('\n');
	if (added.length === 0 && edited === accountsText) return null;
	if (added.length === 0) return edited;
	const separator = edited.trim() === '' ? '' : edited.replace(/\n*$/, '\n');
	return `${separator}${added.join('\n')}\n`;
}
