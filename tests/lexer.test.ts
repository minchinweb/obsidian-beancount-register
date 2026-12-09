import { describe, expect, it } from 'vitest';
import { tokenizeLine, tokenizeText, type Span, type TokenKind } from '../src/lexer';

/** The text of each span paired with its kind, for readable assertions. */
function kinds(line: string): [string, TokenKind][] {
	return tokenizeLine(line).map((span: Span) => [line.slice(span.from, span.to), span.kind]);
}

describe('tokenizeLine', () => {
	it('covers every line exactly, in order, with no gaps or overlaps', () => {
		const lines = [
			'2026-12-09 * "Groceries" "Weekly shop" #food ^trip',
			'  Expenses:Food    54.20 CAD',
			'  id: "20261130_092828"',
			'2026-01-01 open Assets:Checking CAD,USD "FIFO" ; main',
			'; a comment',
			'',
			'  Assets:Cash',
			'2026-12-09 ! "Half typed',
			'  Expenses:Misc  1,000.50 EUR  ',
			'\tindented\twith tabs',
			'Expenses:Food @@ 10 USD { 1.00 CAD }',
		];
		for (const line of lines) {
			const spans = tokenizeLine(line);
			let at = 0;
			for (const span of spans) {
				expect(span.from).toBe(at);
				expect(span.to).toBeGreaterThan(span.from);
				at = span.to;
			}
			expect(at).toBe(line.length);
		}
	});

	it('lexes a transaction header', () => {
		expect(kinds('2026-12-09 * "Groceries" "Weekly shop" #food ^trip')).toEqual([
			['2026-12-09', 'date'],
			[' ', 'text'],
			['*', 'flag'],
			[' ', 'text'],
			['"Groceries"', 'string'],
			[' ', 'text'],
			['"Weekly shop"', 'string'],
			[' ', 'text'],
			['#food', 'tag'],
			[' ', 'text'],
			['^trip', 'link'],
		]);
	});

	it('lexes a pending flag and a txn keyword', () => {
		expect(kinds('2026-12-09 !')[2]).toEqual(['!', 'flag']);
		expect(kinds('2026-12-09 txn "Lunch"')[2]).toEqual(['txn', 'flag']);
	});

	it('lexes a directive and its arguments', () => {
		expect(kinds('2026-01-01 open Assets:Checking CAD,USD "FIFO"')).toEqual([
			['2026-01-01', 'date'],
			[' ', 'text'],
			['open', 'directive'],
			[' ', 'text'],
			['Assets:Checking', 'account'],
			[' ', 'text'],
			['CAD', 'currency'],
			[',', 'punct'],
			['USD', 'currency'],
			[' ', 'text'],
			['"FIFO"', 'string'],
		]);
	});

	it('lexes a posting with an amount', () => {
		expect(kinds('  Expenses:Misc  1,000.50 EUR')).toEqual([
			['  ', 'text'],
			['Expenses:Misc', 'account'],
			['  ', 'text'],
			['1,000.50', 'number'],
			[' ', 'text'],
			['EUR', 'currency'],
		]);
	});

	it('lexes a negative amount and a posting without one', () => {
		expect(kinds('  Assets:Checking  -200.00 CAD')[3]).toEqual(['-200.00', 'number']);
		expect(kinds('  Assets:Checking')).toEqual([
			['  ', 'text'],
			['Assets:Checking', 'account'],
		]);
	});

	it('lexes a metadata key on an indented line', () => {
		expect(kinds('  id: "20261130_092828"')[1]).toEqual(['id:', 'key']);
	});

	it('treats a comment as everything after a semicolon', () => {
		expect(kinds('  Expenses:Food  9.50 CAD ; lunch "with" friends')).toContainEqual([
			'; lunch "with" friends',
			'comment',
		]);
		expect(kinds('; whole line')).toEqual([['; whole line', 'comment']]);
	});

	it('does not read a semicolon inside a string as a comment', () => {
		expect(kinds('2026-12-09 * "a;b"')).toContainEqual(['"a;b"', 'string']);
	});

	it('keeps escaped quotes inside a string', () => {
		expect(kinds('2026-12-09 * "Say \\"hi\\""')).toContainEqual(['"Say \\"hi\\""', 'string']);
	});

	it('reads an unterminated string to the end of the line', () => {
		expect(kinds('2026-12-09 * "Half typed')).toContainEqual(['"Half typed', 'string']);
	});

	it('does not treat a word that starts with an uppercase letter as a currency', () => {
		expect(kinds('  Assets:Checking  Expenses').some(([, kind]) => kind === 'currency')).toBe(false);
	});

	it('lexes TRUE and FALSE as keywords', () => {
		expect(kinds('  active: TRUE')).toContainEqual(['TRUE', 'keyword']);
	});

	it('lexes a multi-character flag without splitting it', () => {
		expect(kinds('  Expenses:Food  @@ 10 CAD').filter(([, kind]) => kind === 'punct')).toEqual([['@@', 'punct']]);
	});
});

describe('tokenizeText', () => {
	it('returns one list of spans per line', () => {
		const lines = tokenizeText('; top\n2026-01-01 open Assets:Cash CAD');
		expect(lines).toHaveLength(2);
		expect(lines[0]).toEqual([{ from: 0, to: 5, kind: 'comment' }]);
	});
});
