/**
 * Parses the body of a `beancount` / `bean` fenced block into transactions.
 *
 * Each entry (a column-0 line plus the indented lines under it) is parsed on
 * its own with the vendored beancount-parser, so one broken entry does not
 * hide the others. Entries that are not transactions, or fail to parse, are
 * reported in `unparsed`.
 */
import { BeancountParser, BeancountSyntaxError, Amount, IncompleteAmount, Transaction as ParsedTransaction } from '../vendor/beancount-parser';

export interface Posting {
	account: string;
	/** Amount as written (e.g. "-200.00"), or null when Beancount will infer it. */
	units: string | null;
	currency: string | null;
	/** The `;` comment at the end of the posting's line, trimmed; null when there is none. */
	note: string | null;
}

export interface Transaction {
	/** YYYY-MM-DD, as written in the file. */
	date: string;
	/** "*", "!", or "" when the header has no flag. */
	flag: string;
	/** First quoted string when there are two; otherwise null. */
	payee: string | null;
	narration: string;
	tags: string[];
	links: string[];
	postings: Posting[];
	/** 0-based line of the header within the block body. */
	line: number;
}

export interface ParsedBlock {
	transactions: Transaction[];
	unparsed: { line: number; text: string }[];
}

/** A column-0 line and the indented lines that belong to it. */
interface Entry {
	/** 0-based line of the entry's first line within the block body. */
	line: number;
	lines: string[];
}

/**
 * Groups body lines into entries. Blank lines and column-0 `;` comment lines end an entry without starting one.
 * An indented `;` comment belongs to the entry above it, as Beancount allows comments inside a transaction.
 */
function splitEntries(lines: readonly string[]): Entry[] {
	const entries: Entry[] = [];
	let current: Entry | null = null;
	for (let index = 0; index < lines.length; index += 1) {
		const line = lines[index].replace(/\r$/, '');
		if (line.trim() === '') {
			current = null;
			continue;
		}
		if (line.trimStart().startsWith(';')) {
			if (current !== null && /^\s/.test(line)) {
				current.lines.push(line);
			} else {
				current = null;
			}
			continue;
		}
		if (!/^\s/.test(line) || current === null) {
			// A column-0 line starts an entry. An indented line with no entry open is kept as its own entry, so it is reported rather than dropped.
			current = { line: index, lines: [line] };
			entries.push(current);
			continue;
		}
		current.lines.push(line);
	}
	return entries;
}

function formatDate(date: Date): string {
	const pad = (n: number): string => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function amountParts(amount: Amount | IncompleteAmount | undefined): { units: string | null; currency: string | null } {
	if (!amount) return { units: null, currency: null };
	if (amount instanceof Amount) {
		return { units: amount.numberText ?? String(amount.number), currency: amount.currency };
	}
	const units = amount.numberText ?? (amount.number === null ? null : String(amount.number));
	return { units, currency: amount.currency };
}

function decimalPlaces(units: string): number {
	const match = /\.(\d+)$/.exec(units);
	return match ? match[1].length : 0;
}

/**
 * Fills in the one posting that has no amount, as Beancount does: it is the
 * negative of the others' sum. Only done when the others share a currency.
 */
function inferMissingAmount(postings: Posting[]): Posting[] {
	const missing = postings.filter((p) => p.units === null);
	const others = postings.filter((p) => p.units !== null);
	if (missing.length !== 1 || others.length === 0) return postings;
	const currencies = new Set(others.map((p) => p.currency));
	if (currencies.size !== 1 || currencies.has(null)) return postings;
	const currency = [...currencies][0];
	const decimals = Math.max(...others.map((p) => decimalPlaces(p.units as string)));
	const sum = others.reduce((total, p) => total + Number(p.units), 0);
	// Rounding to the largest precision used, and to a non-negative zero, keeps the text tidy.
	const value = Math.round(-sum * 10 ** decimals) / 10 ** decimals;
	const units = value.toFixed(decimals);
	return postings.map((p) => (p.units === null ? { ...p, units, currency } : p));
}

/** An indented line that starts an account, optionally after a `*` or `!` flag. Posting metadata starts lowercase, so it does not match. */
const POSTING_LINE = /^\s+(?:[*!]\s+)?[A-Z]/;

/**
 * The `;` comment on each posting line of an entry, in order. Null when the posting lines do not match the
 * parsed postings one for one, so no note is ever attached to the wrong posting.
 */
function postingNotes(lines: readonly string[], postingCount: number): (string | null)[] | null {
	const notes: (string | null)[] = [];
	for (const line of lines.slice(1)) {
		if (!POSTING_LINE.test(line)) continue;
		const at = line.indexOf(';');
		notes.push(at === -1 ? null : line.slice(at + 1).trim() || null);
	}
	return notes.length === postingCount ? notes : null;
}

function toTransaction(parsed: ParsedTransaction, line: number, notes: (string | null)[] | null): Transaction {
	const postings = parsed.postings.map((posting, i) => ({
		account: posting.account,
		...amountParts(posting.amount),
		note: notes?.[i] ?? null,
	}));
	return {
		date: formatDate(parsed.date),
		flag: parsed.flag ?? '',
		payee: parsed.payee ?? null,
		narration: parsed.narration ?? '',
		tags: [...parsed.tags],
		links: [...parsed.links],
		postings: inferMissingAmount(postings),
		line,
	};
}

export function parseBlock(body: string): ParsedBlock {
	const transactions: Transaction[] = [];
	const unparsed: { line: number; text: string }[] = [];

	for (const entry of splitEntries(body.split('\n'))) {
		const text = entry.lines.join('\n');
		let directives;
		try {
			directives = BeancountParser.parse(text).directives;
		} catch (error) {
			const reason = error instanceof BeancountSyntaxError ? error.errors[0]?.message : String(error);
			unparsed.push({ line: entry.line, text: `${entry.lines[0]}  (${reason ?? 'parse error'})` });
			continue;
		}
		for (const directive of directives) {
			if (directive instanceof ParsedTransaction) {
				transactions.push(toTransaction(directive, entry.line, postingNotes(entry.lines, directive.postings.length)));
			} else {
				// Other directives (open, close, balance, ...) are not shown in the register.
				unparsed.push({ line: entry.line, text: entry.lines[0] });
			}
		}
	}

	return { transactions, unparsed };
}
