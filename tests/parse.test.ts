import { describe, expect, it } from 'vitest';
import { parseBlock } from '../src/parse';

const PARIS = `2024-09-26 * "Airbnb Payments" "Paris Trip" #ParisTrip
  id: "20261130_092828"
  Liabilities:CreditCard:MyBank                    -200 EUR
  Expenses:Travel:Accomodation

2024-09-26 * "Café du Coin" "crescents pour petit-déjeuner" #ParisTrip
  Assets:PocketCash:EUR                    -0.70 EUR
  Expenses:Travel:Food`;

describe('parseBlock', () => {
	it('reads two-string headers as payee and narration', () => {
		const { transactions, unparsed } = parseBlock(PARIS);
		expect(unparsed).toEqual([]);
		expect(transactions).toHaveLength(2);
		expect(transactions[0]).toMatchObject({
			date: '2024-09-26',
			flag: '*',
			payee: 'Airbnb Payments',
			narration: 'Paris Trip',
			tags: ['ParisTrip'],
		});
	});

	it('reads postings with amounts and currency', () => {
		const [first] = parseBlock(PARIS).transactions;
		expect(first.postings).toEqual([
			{ account: 'Liabilities:CreditCard:MyBank', units: '-200', currency: 'EUR', note: null },
			// No amount written: filled in as the negative of the other posting.
			{ account: 'Expenses:Travel:Accomodation', units: '200', currency: 'EUR', note: null },
		]);
	});

	it('skips metadata lines without reporting them', () => {
		const { transactions, unparsed } = parseBlock(PARIS);
		expect(transactions[0].postings).toHaveLength(2);
		expect(unparsed).toEqual([]);
	});

	it('treats a single quoted string as narration with no payee', () => {
		const { transactions } = parseBlock('2024-01-02 * "Groceries"\n  Expenses:Food  12.50 USD\n  Assets:Cash');
		expect(transactions[0]).toMatchObject({ payee: null, narration: 'Groceries' });
	});

	it('reads links, and the comment on a posting line as its note', () => {
		const { transactions } = parseBlock(
			'2024-01-02 * "Shop" "Books" ^receipt-7 ; a note "with" quotes\n  Expenses:Books  20 USD ; inline\n  Assets:Cash'
		);
		expect(transactions[0].links).toEqual(['receipt-7']);
		expect(transactions[0].postings[0]).toEqual({ account: 'Expenses:Books', units: '20', currency: 'USD', note: 'inline' });
	});

	it('keeps an indented comment line inside its transaction', () => {
		const { transactions, unparsed } = parseBlock(
			'2024-01-01 * "Shop" "Milk"\n  ; receipt follows\n  Assets:Cash:CAD  -5 CAD\n  Expenses:Food'
		);
		expect(unparsed).toEqual([]);
		expect(transactions).toHaveLength(1);
		expect(transactions[0].postings.map((p) => p.account)).toEqual(['Assets:Cash:CAD', 'Expenses:Food']);
	});

	it('does not treat a semicolon inside quotes as a comment', () => {
		const { transactions } = parseBlock('2024-01-02 * "A;B" "C"\n  Expenses:X  1 USD');
		expect(transactions[0]).toMatchObject({ payee: 'A;B', narration: 'C' });
	});

	it('reports other directives and garbage instead of dropping them', () => {
		const { transactions, unparsed } = parseBlock(
			'2024-01-01 open Assets:Cash USD\n2024-01-02 * "x"\n  Expenses:X  1 USD\nnot beancount at all'
		);
		expect(transactions).toHaveLength(1);
		expect(unparsed).toHaveLength(2);
		expect(unparsed[0].text).toBe('2024-01-01 open Assets:Cash USD');
		// Unreadable entries keep their first line and carry the parser's reason.
		expect(unparsed[1].text.startsWith('not beancount at all  (')).toBe(true);
	});

	it('keeps good entries when one entry in the middle is broken', () => {
		const { transactions, unparsed } = parseBlock(
			[
				'2024-01-15 * "Coffee"',
				'  Expenses:Food  5.00 USD',
				'  Assets:Bank   -5.00 USD',
				'',
				'2024-01-16 * "Half typed',
				'  Expenses:Food  5.00 USD',
				'  Assets:Bank   -5.00 USD',
				'',
				'2024-01-17 * "Lunch"',
				'  Expenses:Food  7.00 USD',
				'  Assets:Bank   -7.00 USD',
			].join('\n')
		);
		expect(transactions.map((t) => t.narration)).toEqual(['Coffee', 'Lunch']);
		expect(transactions[1].line).toBe(8);
		expect(unparsed).toHaveLength(1);
		expect(unparsed[0].line).toBe(4);
	});

	it('formats the date as written in the file', () => {
		const { transactions } = parseBlock('2024-02-29 * "Leap" ""\n  Expenses:X  1 USD\n  Assets:Cash');
		expect(transactions[0].date).toBe('2024-02-29');
	});

	it('uses the parser number spelling, which drops thousands separators', () => {
		const { transactions } = parseBlock('2024-01-02 * "a" "b"\n  Expenses:X  1,000.50 USD\n  Assets:Cash');
		expect(transactions[0].postings[0]).toEqual({ account: 'Expenses:X', units: '1000.50', currency: 'USD', note: null });
	});

	it('returns no transactions for an empty block', () => {
		expect(parseBlock('')).toEqual({ transactions: [], unparsed: [] });
	});

	it('accepts CRLF line endings', () => {
		const { transactions } = parseBlock('2024-01-02 * "a" "b"\r\n  Expenses:X  1 USD\r\n  Assets:Cash');
		expect(transactions[0].postings).toHaveLength(2);
	});

	it('fills in the one missing amount as the negative of the others', () => {
		const { transactions } = parseBlock('2026-12-01 * "Groceries" "Weekly shop"\n  Expenses:Food  54.20 USD\n  Assets:Checking');
		expect(transactions[0].postings[1]).toEqual({ account: 'Assets:Checking', units: '-54.20', currency: 'USD', note: null });
	});

	it('leaves a missing amount alone when the other amounts mix currencies', () => {
		const { transactions } = parseBlock('2026-12-01 * "x"\n  Expenses:A  1 USD\n  Expenses:B  2 EUR\n  Assets:Cash');
		expect(transactions[0].postings[2]).toEqual({ account: 'Assets:Cash', units: null, currency: null, note: null });
	});

	it('reads the ; comment on each posting line as its note', () => {
		const { transactions } = parseBlock(
			['2026-01-01 * "" "Sample trip"', '  Assets:Odometer  -1,000 KM  ; start reading', '  Assets:Odometer      14 KM', '  Equity:Odometer'].join('\n')
		);
		expect(transactions[0].postings.map((p) => p.note)).toEqual(['start reading', null, null]);
	});

	it('does not mistake posting metadata or a flagged posting for a note', () => {
		const { transactions } = parseBlock(
			['2026-01-01 * "x"', '  * Assets:Cash  -5 USD  ; cash out', '    purpose: "lunch"', '  Expenses:Food'].join('\n')
		);
		expect(transactions[0].postings.map((p) => p.note)).toEqual(['cash out', null]);
	});
});
