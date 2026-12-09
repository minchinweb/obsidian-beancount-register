import { findLedgerFences } from './fences';

// Pure logic only: no Obsidian imports, so the tests can load it.

export interface PostingDraft {
	account: string;
	/** Empty when Beancount should infer the amount. */
	amount: string;
	currency: string;
}

export interface TransactionDraft {
	/** YYYY-MM-DD */
	date: string;
	flag: '*' | '!';
	/** Empty for no payee. */
	payee: string;
	narration: string;
	postings: PostingDraft[];
}

/** Where to put text in a note, as a CodeMirror-style position. */
export interface Insertion {
	/** 0-based line. */
	line: number;
	ch: number;
	text: string;
}

const ACCOUNT_RE = /^(Assets|Liabilities|Equity|Income|Expenses)(:[A-Z0-9][A-Za-z0-9-]*)+$/;
const AMOUNT_RE = /^[-+]?(\d+(\.\d+)?|\.\d+)$/;
const CURRENCY_RE = /^[A-Z][A-Z0-9'._-]*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const CLOSING_FENCE_RE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/;

/** Postings with nothing typed in them are left out. A row with only some fields filled in is kept. */
export function dropBlankPostings(postings: PostingDraft[]): PostingDraft[] {
	return postings.filter((posting) => [posting.account, posting.amount, posting.currency].some((field) => field.trim() !== ''));
}

/** Problems that would stop the transaction from being valid Beancount. Empty when it is valid. */
export function validateTransaction(draft: TransactionDraft): string[] {
	const errors: string[] = [];

	// Date rolls 2026-02-30 over to March, so check that the date survives the round trip.
	const parsed = new Date(`${draft.date}T00:00:00Z`);
	if (!DATE_RE.test(draft.date) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== draft.date) {
		errors.push('The date must be a real date.');
	}
	if (draft.postings.length < 2) {
		errors.push('A transaction needs at least two postings.');
	}

	let missing = 0;
	const totals = new Map<string, number>();
	for (const posting of draft.postings) {
		const account = posting.account.trim();
		if (account === '') {
			errors.push('Every posting needs an account.');
		} else if (!ACCOUNT_RE.test(account)) {
			errors.push(
				account.includes('_')
					? `"${account}" is not an account. Underscores are not allowed in account names; use a dash instead.`
					: `"${account}" is not an account. Start with Assets, Liabilities, Equity, Income or Expenses.`
			);
		}

		const amount = posting.amount.trim();
		if (amount === '') {
			missing += 1;
			continue;
		}
		const currency = posting.currency.trim();
		if (!AMOUNT_RE.test(amount)) {
			errors.push(`"${amount}" is not a number.`);
		} else if (!CURRENCY_RE.test(currency)) {
			errors.push(`Add a currency for ${amount} (for example USD).`);
		} else {
			totals.set(currency, (totals.get(currency) ?? 0) + Number(amount));
		}
	}

	if (missing > 1) {
		errors.push('Only one posting can leave its amount empty.');
	}
	if (missing === 1 && totals.size > 1) {
		errors.push('Leave an amount empty only when the other amounts use one currency.');
	}
	if (missing === 0) {
		for (const [currency, total] of totals) {
			if (Math.abs(total) > 1e-9) {
				errors.push(`The ${currency} postings do not balance (off by ${total.toFixed(2)}).`);
			}
		}
	}

	return errors;
}

/** A Beancount string, with backslashes and quotes escaped. */
function quote(text: string): string {
	return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

/** The transaction as Beancount text, without indentation. Assumes the draft is valid. */
export function formatTransaction(draft: TransactionDraft): string {
	// Beancount reads a lone string as the narration, so a payee with no narration needs an empty one after it.
	const payee = draft.payee.trim();
	const narration = draft.narration.trim();
	const strings = payee === '' ? (narration === '' ? [] : [quote(narration)]) : [quote(payee), quote(narration)];
	const header = [draft.date, draft.flag, ...strings].join(' ');

	const postings = draft.postings.map((posting) => ({
		account: posting.account.trim(),
		amount: posting.amount.trim().replace(/^([-+]?)\./, '$10.'),
		currency: posting.currency.trim(),
	}));
	const column = Math.max(...postings.map((posting) => posting.account.length)) + 2;
	const lines = postings.map((posting) => {
		const amount = posting.amount === '' ? '' : `${posting.amount} ${posting.currency}`;
		return `  ${posting.account.padEnd(column)}${amount}`.trimEnd();
	});

	return [header, ...lines].join('\n');
}

/**
 * Where a new transaction goes: at the end of the ledger block the cursor is in, else at the end of
 * the note's last ledger block, else in a new block after the cursor line.
 */
export function planInsertion(noteText: string, cursorLine: number, transaction: string): Insertion {
	const lines = noteText.split('\n');
	const fences = findLedgerFences(lines);
	const target =
		fences.find((fence) => cursorLine >= fence.openLine && cursorLine <= fence.closeLine) ??
		fences[fences.length - 1];

	if (!target) {
		const end = lines[cursorLine] ?? '';
		return {
			line: cursorLine,
			ch: end.length,
			text: `\n\n\`\`\`beancount\n${transaction}\n\`\`\``,
		};
	}

	// Match the opener's indentation, so a block inside a list item stays inside it.
	const indent = /^ */.exec(lines[target.openLine])?.[0] ?? '';
	const body = transaction
		.split('\n')
		.map((line) => (line === '' ? line : indent + line))
		.join('\n');
	const bodyEndsWithContent = target.body.length > 0 && target.body[target.body.length - 1].trim() !== '';
	const separator = bodyEndsWithContent ? '\n' : '';

	const closed = target.closeLine > target.openLine && CLOSING_FENCE_RE.test(lines[target.closeLine]);
	if (closed) {
		return { line: target.closeLine, ch: 0, text: `${separator}${body}\n` };
	}
	// Unclosed block: it runs to the end of the note, so add after its last line.
	const last = lines[target.closeLine] ?? '';
	return { line: target.closeLine, ch: last.length, text: `\n${separator}${body}` };
}
