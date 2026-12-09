import type { ParsedBlock, Posting, Transaction } from './parse';

const COLUMNS = ['Date', 'Payee', 'Account', 'Memo', 'Debit', '*', 'Credit', 'Balance'] as const;
const RIGHT_ALIGNED = new Set<string>(['Debit', 'Credit', 'Balance']);

/** A class per column, so each can be sized in styles.css (`.bc-col-*`). */
const COLUMN_CLASS: Record<(typeof COLUMNS)[number], string> = {
	Date: 'bc-col-date',
	Payee: 'bc-col-payee',
	Account: 'bc-col-account',
	Memo: 'bc-col-memo',
	Debit: 'bc-col-debit',
	'*': 'bc-col-flag',
	Credit: 'bc-col-credit',
	Balance: 'bc-col-balance',
};

/** One register: the transactions that share an account, drawn from that account's side. */
export interface Register {
	/** The account this register is for; null only for a transaction with no postings. */
	account: string | null;
	transactions: Transaction[];
}

/** Assets and Liabilities are the accounts a register is usually kept for. */
function isBalanceSheet(account: string): boolean {
	return /^(Assets|Liabilities)(:|$)/.test(account);
}

/**
 * Groups transactions into registers. Each register takes the account that
 * the most remaining transactions share. On a tie, an Assets or Liabilities
 * account wins over one from Expenses, Income or Equity; after that, the
 * account that appears first in the file. Transactions with no common account
 * become separate registers, one each.
 */
export function groupRegisters(transactions: readonly Transaction[]): Register[] {
	const registers: Register[] = [];
	let remaining = [...transactions];
	while (remaining.length > 0) {
		const [first, ...rest] = remaining;
		if (first.postings.length === 0) {
			registers.push({ account: null, transactions: [first] });
			remaining = rest;
			continue;
		}
		// Map keeps insertion order, so the first account to reach the top count wins a tie.
		const counts = new Map<string, number>();
		for (const txn of remaining) {
			for (const account of new Set(txn.postings.map((p) => p.account))) {
				counts.set(account, (counts.get(account) ?? 0) + 1);
			}
		}
		let account = first.postings[0].account;
		let best = 0;
		for (const [candidate, count] of counts) {
			const beatsOnTie = count === best && isBalanceSheet(candidate) && !isBalanceSheet(account);
			if (count > best || beatsOnTie) {
				account = candidate;
				best = count;
			}
		}
		const group = remaining.filter((txn) => txn.postings.some((p) => p.account === account));
		registers.push({ account, transactions: group });
		remaining = remaining.filter((txn) => !group.includes(txn));
	}
	return registers;
}

/**
 * The currency shown in a register's title bar: the one currency all its
 * amounts share. Null when they mix currencies or none is known, and each
 * amount then shows its own currency.
 */
export function registerCurrency(register: Register): string | null {
	const currencies = new Set<string>();
	for (const txn of register.transactions) {
		for (const posting of txn.postings) {
			if (register.account !== null && posting.account !== register.account) continue;
			if (posting.currency !== null) currencies.add(posting.currency);
		}
	}
	return currencies.size === 1 ? [...currencies][0] : null;
}

/** The same posting seen from the other side: its amount negated, so it moves the register account the opposite way. */
function fromOtherSide(posting: Posting): Posting {
	if (posting.units === null) return posting;
	const units = posting.units.startsWith('-') ? posting.units.slice(1) : `-${posting.units.replace(/^\+/, '')}`;
	return { ...posting, units };
}

/**
 * Rows of one transaction. Each posting on the register account gets its own row. When there is one other
 * account, its row shows the register account's amount, which is the same amount. With several other accounts,
 * each row shows that account's own amount, and the register account's total is not repeated.
 * Other accounts are paired with the rows in order; a row left without one has no counterpart.
 */
function transactionRows(
	txn: Transaction,
	account: string | null
): { posting: Posting | null; counterpart: string; amount: Posting | null; source: Posting | null }[] {
	if (account === null) {
		if (txn.postings.length === 0) return [{ posting: null, counterpart: '', amount: null, source: null }];
		return txn.postings.map((posting) => ({ posting, counterpart: posting.account, amount: posting, source: posting }));
	}
	const own = txn.postings.filter((p) => p.account === account);
	const others = txn.postings.filter((p) => p.account !== account);
	const count = Math.max(own.length, others.length, 1);
	return Array.from({ length: count }, (_, i) => {
		if (others.length === 1) {
			return { posting: own[i] ?? null, counterpart: others[0].account, amount: own[i] ?? null, source: own[i] ?? null };
		}
		const other = others[i];
		return {
			posting: own[i] ?? null,
			counterpart: other?.account ?? '',
			amount: other ? fromOtherSide(other) : null,
			source: other ?? null,
		};
	});
}

/**
 * An account name with a zero-width space after each colon, so a long name can
 * wrap at its segments. Only the Account cell uses it; the title bar does not.
 */
export function breakableAccount(account: string): string {
	return account.replace(/:/g, ':​');
}

/**
 * Splits a posting's amount into the Debit and Credit cells, as a bank
 * statement does: money going out (a negative amount) is a debit, and money
 * coming in (a positive amount) is a credit. Shown as the absolute value. The
 * currency is appended only when the title bar does not already show it.
 */
function debitCredit(posting: Posting | null, currency: string | null): { debit: string; credit: string } {
	if (posting === null || posting.units === null) return { debit: '', credit: '' };
	const negative = posting.units.startsWith('-');
	const magnitude = posting.units.replace(/^[-+]/, '');
	const text = currency !== null ? magnitude : `${magnitude} ${posting.currency ?? ''}`.trim();
	return negative ? { debit: text, credit: '' } : { debit: '', credit: text };
}

function drawRegister(register: Register, container: HTMLElement): void {
	const currency = registerCurrency(register);
	const account = register.account;

	// The block scrolls sideways when the table is wider than the note.
	const block = container.createEl('div', { cls: 'bc-block' });
	if (account !== null || currency !== null) {
		const title = block.createEl('div', { cls: 'bc-title' });
		title.createEl('span', { text: account ?? '', cls: 'bc-title-account' });
		title.createEl('span', { text: currency ?? '', cls: 'bc-title-currency' });
	}

	const table = block.createEl('table', { cls: 'bc-register' });
	const head = table.createEl('thead').createEl('tr');
	for (const name of COLUMNS) {
		const numeric = RIGHT_ALIGNED.has(name) ? 'bc-num' : '';
		head.createEl('th', { text: name, cls: [COLUMN_CLASS[name], numeric].filter(Boolean).join(' ') });
	}

	const body = table.createEl('tbody');
	for (const txn of register.transactions) {
		const rows = transactionRows(txn, account);
		// Notes on postings that no row shows have nowhere to go on a row, so they go in the footer.
		const unshownNotes = txn.postings.filter((p) => p.note && !rows.some((item) => item.source === p));
		// With per-line notes, each row's note goes in the Memo cell and the narration moves to a footer row.
		const perLine = rows.some((item) => item.source?.note) || unshownNotes.length > 0;
		rows.forEach((item, i) => {
			const row = body.createEl('tr', { cls: i === 0 ? 'bc-txn-start' : '' });
			const span = rows.length;
			if (i === 0) {
				row.createEl('td', { text: txn.date, cls: COLUMN_CLASS.Date }).rowSpan = span;
				row.createEl('td', { text: txn.payee ?? '', cls: COLUMN_CLASS.Payee }).rowSpan = span;
			}
			row.createEl('td', { text: breakableAccount(item.counterpart), cls: COLUMN_CLASS.Account });
			if (perLine) {
				row.createEl('td', { text: item.source?.note ?? '', cls: COLUMN_CLASS.Memo });
			} else if (i === 0) {
				// The memo is the transaction's narration, spanned like the payee.
				row.createEl('td', { text: txn.narration, cls: COLUMN_CLASS.Memo }).rowSpan = span;
			}

			const { debit, credit } = debitCredit(item.amount, currency);
			row.createEl('td', { text: debit, cls: `bc-num ${COLUMN_CLASS.Debit}` });
			if (i === 0) {
				// The flag sits between Debit and Credit, so it is spanned here and skipped by the rows below.
				row.createEl('td', { text: txn.flag, cls: COLUMN_CLASS['*'] }).rowSpan = span;
			}
			row.createEl('td', { text: credit, cls: `bc-num ${COLUMN_CLASS.Credit}` });
			// Balance: deferred. Empty for now.
			row.createEl('td', { text: '', cls: `bc-num bc-empty ${COLUMN_CLASS.Balance}` });
		});
		if (perLine) {
			// Footer rows sit under the transaction's rows and span the whole table: the narration, then each counterpart note.
			const footerTexts = [
				...(txn.narration !== '' ? [txn.narration] : []),
				...unshownNotes.map((p) => `${p.account}: ${p.note}`),
			];
			for (const text of footerTexts) {
				const footer = body.createEl('tr', { cls: 'bc-txn-footer' });
				footer.createEl('td', { text, cls: COLUMN_CLASS.Memo }).colSpan = COLUMNS.length;
			}
		}
	}
}

/**
 * Draws a parsed block as one register per account group. Each register has
 * a title bar naming its account and, when its amounts share one, its
 * currency. Amounts are shown from the register account's side, with the
 * other accounts in the Account column. The Balance column is present but
 * left empty until balances are computed.
 */
export function renderRegister(parsed: ParsedBlock, container: HTMLElement): void {
	container.empty();

	for (const register of groupRegisters(parsed.transactions)) {
		drawRegister(register, container);
	}

	if (parsed.unparsed.length > 0) {
		const notes = container.createEl('div', { cls: 'bc-error' });
		notes.createEl('div', { text: 'Not shown in the register:' });
		for (const item of parsed.unparsed) {
			notes.createEl('div', { text: `line ${item.line + 1}: ${item.text.trim()}` });
		}
	}
}
