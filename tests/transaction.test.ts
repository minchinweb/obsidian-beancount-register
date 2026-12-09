import { describe, expect, it } from 'vitest';
import { dropBlankPostings, formatTransaction, planInsertion, validateTransaction, type TransactionDraft } from '../src/transaction';
import { openedAccounts } from '../src/ledger';

function draft(overrides: Partial<TransactionDraft> = {}): TransactionDraft {
	return {
		date: '2026-12-09',
		flag: '*',
		payee: 'Groceries',
		narration: 'Weekly shop',
		postings: [
			{ account: 'Expenses:Food', amount: '54.20', currency: 'USD' },
			{ account: 'Assets:Checking', amount: '', currency: '' },
		],
		...overrides,
	};
}

describe('validateTransaction', () => {
	it('accepts a balanced transaction with one inferred amount', () => {
		expect(validateTransaction(draft())).toEqual([]);
	});

	it('accepts postings that balance exactly', () => {
		const balanced = draft({
			postings: [
				{ account: 'Expenses:Food', amount: '10.00', currency: 'USD' },
				{ account: 'Assets:Checking', amount: '-10.00', currency: 'USD' },
			],
		});
		expect(validateTransaction(balanced)).toEqual([]);
	});

	it('reports postings that do not balance', () => {
		const unbalanced = draft({
			postings: [
				{ account: 'Expenses:Food', amount: '10.00', currency: 'USD' },
				{ account: 'Assets:Checking', amount: '-9.00', currency: 'USD' },
			],
		});
		expect(validateTransaction(unbalanced)).toEqual(['The USD postings do not balance (off by 1.00).']);
	});

	it('rejects two empty amounts', () => {
		const errors = validateTransaction(
			draft({
				postings: [
					{ account: 'Expenses:Food', amount: '', currency: '' },
					{ account: 'Assets:Checking', amount: '', currency: '' },
				],
			})
		);
		expect(errors).toContain('Only one posting can leave its amount empty.');
	});

	it('rejects an account that does not start with a root', () => {
		const errors = validateTransaction(
			draft({ postings: [{ account: 'Food', amount: '1', currency: 'USD' }, { account: 'Assets:Checking', amount: '', currency: '' }] })
		);
		expect(errors[0]).toBe('"Food" is not an account. Start with Assets, Liabilities, Equity, Income or Expenses.');
	});

	it('accepts an amount with no digit before the point', () => {
		const leading = draft({
			postings: [
				{ account: 'Expenses:Food', amount: '.56', currency: 'CAD' },
				{ account: 'Assets:Checking', amount: '-0.56', currency: 'CAD' },
			],
		});
		expect(validateTransaction(leading)).toEqual([]);
	});

	it('explains that underscores are not allowed in account names', () => {
		const errors = validateTransaction(
			draft({ postings: [{ account: 'Liabilities:My_Card', amount: '1', currency: 'CAD' }, { account: 'Assets:Checking', amount: '', currency: '' }] })
		);
		expect(errors[0]).toBe('"Liabilities:My_Card" is not an account. Underscores are not allowed in account names; use a dash instead.');
	});

	it('requires a currency with an amount', () => {
		const errors = validateTransaction(
			draft({ postings: [{ account: 'Expenses:Food', amount: '5', currency: '' }, { account: 'Assets:Checking', amount: '', currency: '' }] })
		);
		expect(errors).toContain('Add a currency for 5 (for example USD).');
	});

	it('does not require a narration', () => {
		expect(validateTransaction(draft({ narration: '  ' }))).toEqual([]);
	});

	it('requires at least two postings', () => {
		expect(validateTransaction(draft({ postings: [] }))).toContain('A transaction needs at least two postings.');
	});

	it('rejects a date that is not real', () => {
		expect(validateTransaction(draft({ date: '2026-02-30' }))).toContain('The date must be a real date.');
	});
});

describe('dropBlankPostings', () => {
	it('keeps rows with any field filled in and drops fully blank rows', () => {
		const kept = dropBlankPostings([
			{ account: '', amount: '', currency: '' },
			{ account: 'Assets:Checking', amount: '', currency: '' },
			{ account: '', amount: '', currency: 'CAD' },
		]);
		expect(kept).toEqual([
			{ account: 'Assets:Checking', amount: '', currency: '' },
			{ account: '', amount: '', currency: 'CAD' },
		]);
	});
});

describe('formatTransaction', () => {
	it('writes the header, aligned postings, and an empty amount for the inferred posting', () => {
		expect(formatTransaction(draft())).toBe(
			['2026-12-09 * "Groceries" "Weekly shop"', '  Expenses:Food    54.20 USD', '  Assets:Checking'].join('\n')
		);
	});

	it('leaves out the narration when there is none', () => {
		expect(formatTransaction(draft({ payee: 'Groceries', narration: 'Weekly shop' })).split('\n')[0]).toBe(
			'2026-12-09 * "Groceries" "Weekly shop"'
		);
		expect(formatTransaction(draft({ payee: '', narration: ' ' })).split('\n')[0]).toBe('2026-12-09 *');
	});

	it('keeps a payee with no narration by writing an empty narration after it', () => {
		expect(formatTransaction(draft({ narration: '' })).split('\n')[0]).toBe('2026-12-09 * "Groceries" ""');
	});

	it('writes no strings when there is neither payee nor narration', () => {
		expect(formatTransaction(draft({ payee: '', narration: '' })).split('\n')[0]).toBe('2026-12-09 *');
	});

	it('leaves out the payee when there is none', () => {
		expect(formatTransaction(draft({ payee: '', flag: '!' })).split('\n')[0]).toBe('2026-12-09 ! "Weekly shop"');
	});

	it('writes an amount with no digit before the point with a leading zero', () => {
		const formatted = formatTransaction(
			draft({
				postings: [
					{ account: 'Expenses:Food', amount: '.56', currency: 'CAD' },
					{ account: 'Assets:Checking', amount: '-.56', currency: 'CAD' },
				],
			})
		);
		expect(formatted.split('\n')).toEqual([
			'2026-12-09 * "Groceries" "Weekly shop"',
			'  Expenses:Food    0.56 CAD',
			'  Assets:Checking  -0.56 CAD',
		]);
	});

	it('escapes quotes and backslashes in strings', () => {
		expect(formatTransaction(draft({ narration: 'Say "hi" \\ bye' })).split('\n')[0]).toBe(
			'2026-12-09 * "Groceries" "Say \\"hi\\" \\\\ bye"'
		);
	});
});

describe('planInsertion', () => {
	const transaction = '2026-12-09 * "Lunch"\n  Expenses:Food  9.50 USD\n  Assets:Checking';

	it('starts a new block after the cursor line when the note has none', () => {
		const note = '# Day\n\nSome text';
		expect(planInsertion(note, 1, transaction)).toEqual({
			line: 1,
			ch: 0,
			text: `\n\n\`\`\`beancount\n${transaction}\n\`\`\``,
		});
	});

	it('extends the last block when the cursor is outside any block', () => {
		const note = ['```beancount', '2026-12-01 * "A"', '```', 'text', '```beancount', '2026-12-02 * "B"', '```'].join('\n');
		expect(planInsertion(note, 3, transaction)).toEqual({ line: 6, ch: 0, text: `\n${transaction}\n` });
	});

	it('extends the block the cursor is in', () => {
		const note = ['```beancount', '2026-12-01 * "A"', '```', 'text', '```beancount', '2026-12-02 * "B"', '```'].join('\n');
		expect(planInsertion(note, 1, transaction)).toEqual({ line: 2, ch: 0, text: `\n${transaction}\n` });
	});

	it('does not add a blank line before the transaction in an empty block', () => {
		const note = '```beancount\n```';
		expect(planInsertion(note, 0, transaction)).toEqual({ line: 1, ch: 0, text: `${transaction}\n` });
	});

	it('keeps the indentation of a block inside a list item', () => {
		const note = ['- Shopping', '  ```beancount', '  2026-12-01 * "A"', '    Expenses:Food  1.00 USD', '  ```'].join('\n');
		expect(planInsertion(note, 0, transaction)).toEqual({
			line: 4,
			ch: 0,
			text: '\n  2026-12-09 * "Lunch"\n    Expenses:Food  9.50 USD\n    Assets:Checking\n',
		});
	});

	it('adds after the last line of an unclosed block', () => {
		const lastLine = '  Expenses:Food  1.00 USD';
		const note = ['```beancount', '2026-12-01 * "A"', lastLine].join('\n');
		expect(planInsertion(note, 0, transaction)).toEqual({
			line: 2,
			ch: lastLine.length,
			text: `\n\n${transaction}`,
		});
	});
});

describe('openedAccounts', () => {
	it('lists opened accounts, sorted, ignoring comments and other directives', () => {
		const text = [
			'; 2024-01-01 open Expenses:Ghost',
			'2024-01-01 open Expenses:Food',
			'2024-01-01 open Assets:Checking USD',
			'2026-01-01 close Assets:Old',
		].join('\n');
		expect(openedAccounts(text)).toEqual([
			{ account: 'Assets:Checking', date: '2024-01-01', currencies: ['USD'] },
			{ account: 'Expenses:Food', date: '2024-01-01', currencies: [] },
		]);
	});
});
