import { describe, expect, it } from 'vitest';
import {
	accountUse,
	currencyUse,
	knownCurrencies,
	normalizeFolder,
	openAccounts,
	openCommodities,
	rankNames,
	type AccountUse,
} from '../src/ledger';

describe('rankNames', () => {
	const accounts = ['Expenses:Food', 'Expenses:Travel:Food', 'Assets:Food-Pantry', 'Expenses:Fuel'];

	it('lists names starting with the query first, then names containing it', () => {
		const mixed = ['Expenses:Travel:Food', 'Food Court', 'Expenses:Food'];
		expect(rankNames(mixed, 'food')).toEqual(['Food Court', 'Expenses:Travel:Food', 'Expenses:Food']);
	});

	it('falls back to subsequence matches', () => {
		expect(rankNames(accounts, 'exp:fd')).toEqual(['Expenses:Food', 'Expenses:Travel:Food']);
	});

	it('returns everything for an empty query', () => {
		expect(rankNames(accounts, '  ')).toEqual(accounts);
	});

	it('caps the list', () => {
		const many = Array.from({ length: 80 }, (_, i) => `Expenses:Item${i}`);
		expect(rankNames(many, 'expenses')).toHaveLength(50);
	});
});

/** Shorthand for a usage map: account -> { date, currencies }. */
function uses(entries: [string, string, string[]?][]): Map<string, AccountUse> {
	return new Map(entries.map(([account, date, currencies = []]) => [account, { date, currencies }]));
}

describe('normalizeFolder', () => {
	it('trims slashes and whitespace', () => {
		expect(normalizeFolder('  /Money/Ledger/ ')).toBe('Money/Ledger');
		expect(normalizeFolder('Ledger\\')).toBe('Ledger');
	});

	it('falls back to Ledger when empty', () => {
		expect(normalizeFolder('   ')).toBe('Ledger');
		expect(normalizeFolder('/')).toBe('Ledger');
	});
});

describe('accountUse', () => {
	it('finds the earliest date per account across fences', () => {
		const note = [
			'# Day',
			'```beancount',
			'2026-12-02 * "Lunch"',
			'  Expenses:Food  9.50 USD',
			'  Assets:Checking',
			'```',
			'```bean',
			'2026-12-01 * "Groceries"',
			'  Expenses:Food  54.20 USD',
			'  Assets:Checking',
			'```',
		].join('\n');

		const usage = accountUse(note);
		expect(usage.get('Expenses:Food')?.date).toBe('2026-12-01');
		expect(usage.get('Assets:Checking')?.date).toBe('2026-12-01');
	});

	it('collects every currency used on each account', () => {
		const note = [
			'```beancount',
			'2026-12-01 * "Metro"',
			'  Expenses:Travel:Transport  12.00 EUR',
			'  Assets:PocketCash:EUR',
			'2026-12-02 * "Lunch"',
			'  Expenses:Food  9.50 USD',
			'  Assets:Checking',
			'2026-12-03 * "Dinner"',
			'  Expenses:Food  20.00 EUR',
			'  Assets:Checking  -20.00 USD',
			'```',
		].join('\n');

		const usage = accountUse(note);
		expect(usage.get('Expenses:Food')?.currencies).toEqual(['EUR', 'USD']);
		expect(usage.get('Assets:Checking')?.currencies).toEqual(['USD']);
		// The posting without an amount takes EUR from the balancing posting in its transaction.
		expect(usage.get('Assets:PocketCash:EUR')?.currencies).toEqual(['EUR']);
	});

	it('ignores open directives and text outside ledger fences', () => {
		const note = [
			'Expenses:Misc is only mentioned in prose.',
			'```beancount',
			'2026-01-01 open Assets:Checking USD',
			'```',
		].join('\n');

		expect(accountUse(note).size).toBe(0);
	});

	it('skips a broken entry but keeps the good ones', () => {
		const note = [
			'```beancount',
			'2026-12-01 * "Half typed',
			'  Expenses:Broken  1.00 USD',
			'2026-12-02 * "Lunch"',
			'  Expenses:Food  9.50 USD',
			'  Assets:Checking',
			'```',
		].join('\n');

		const usage = accountUse(note);
		expect(usage.has('Expenses:Broken')).toBe(false);
		expect(usage.get('Expenses:Food')?.date).toBe('2026-12-02');
	});
});

describe('openAccounts', () => {
	it('opens a new account on its first use', () => {
		const text = '2024-01-01 open Assets:Checking\n';

		expect(openAccounts(text, uses([['Expenses:Food', '2026-12-01']]))).toBe(
			'2024-01-01 open Assets:Checking\n2026-12-01 open Expenses:Food\n'
		);
	});

	it('moves an open date back to the first use', () => {
		const text = '2026-06-01 open Assets:Checking USD ; main account\n';

		expect(openAccounts(text, uses([['Assets:Checking', '2026-01-15', ['USD']]]))).toBe(
			'2026-01-15 open Assets:Checking USD ; main account\n'
		);
	});

	it('leaves an open that is already early enough alone', () => {
		const text = '2024-01-01 open Assets:Checking\n';

		expect(openAccounts(text, uses([['Assets:Checking', '2026-12-01']]))).toBeNull();
	});

	it('does not treat a commented-out open as an open', () => {
		const text = '; 2024-01-01 open Expenses:Food\n';

		expect(openAccounts(text, uses([['Expenses:Food', '2026-12-01']]))).toBe(
			'; 2024-01-01 open Expenses:Food\n2026-12-01 open Expenses:Food\n'
		);
	});

	it('adds new accounts in name order', () => {
		const usage = uses([
			['Expenses:Food', '2026-12-01'],
			['Assets:Cash', '2026-12-01'],
		]);

		expect(openAccounts('', usage)).toBe('2026-12-01 open Assets:Cash\n2026-12-01 open Expenses:Food\n');
	});

	it('lists currencies on a new open', () => {
		expect(openAccounts('', uses([['Expenses:Food', '2026-12-01', ['USD', 'EUR']]]))).toBe(
			'2026-12-01 open Expenses:Food EUR,USD\n'
		);
	});

	it('adds a missing currency to an existing currency list', () => {
		const text = '2024-01-01 open Assets:Checking USD ; main account\n';

		expect(openAccounts(text, uses([['Assets:Checking', '2026-12-01', ['EUR', 'USD']]]))).toBe(
			'2024-01-01 open Assets:Checking USD,EUR ; main account\n'
		);
	});

	it('does not add a currency to an open that accepts any currency', () => {
		const text = '2024-01-01 open Expenses:Food\n';

		expect(openAccounts(text, uses([['Expenses:Food', '2026-12-01', ['EUR']]]))).toBeNull();
	});

	it('keeps a booking method when it adds a currency', () => {
		const text = '2024-01-01 open Assets:Checking USD "FIFO"\n';

		expect(openAccounts(text, uses([['Assets:Checking', '2026-12-01', ['EUR']]]))).toBe(
			'2024-01-01 open Assets:Checking USD,EUR "FIFO"\n'
		);
	});

	it('changes the date and the currencies together', () => {
		const text = '2026-06-01 open Assets:Checking USD\n';

		expect(openAccounts(text, uses([['Assets:Checking', '2026-01-15', ['EUR']]]))).toBe(
			'2026-01-15 open Assets:Checking USD,EUR\n'
		);
	});
});

describe('currencyUse', () => {
	it('finds the earliest date each currency is posted', () => {
		const note = [
			'```beancount',
			'2026-12-02 * "Lunch"',
			'  Expenses:Food  9.50 CAD',
			'  Assets:Cash',
			'2026-12-01 * "Dinner"',
			'  Expenses:Food  20.00 EUR',
			'  Assets:Cash  -20.00 EUR',
			'```',
		].join('\n');
		const usage = currencyUse(note);
		expect(usage.get('CAD')).toBe('2026-12-02');
		expect(usage.get('EUR')).toBe('2026-12-01');
		expect(usage.size).toBe(2);
	});
});

describe('knownCurrencies', () => {
	it('lists commodity declarations and currencies on opens, sorted and unique', () => {
		const text = [
			'2024-01-01 open Assets:Checking CAD,USD',
			'2026-12-01 commodity EUR',
			'2026-12-01 commodity CAD',
			'; 2020-01-01 commodity JPY',
		].join('\n');
		expect(knownCurrencies(text)).toEqual(['CAD', 'EUR', 'USD']);
	});
});

describe('openCommodities', () => {
	it('adds a commodity line for a new currency', () => {
		expect(openCommodities('2024-01-01 open Assets:Cash\n', new Map([['CAD', '2026-12-01']]))).toBe(
			'2024-01-01 open Assets:Cash\n2026-12-01 commodity CAD\n'
		);
	});

	it('moves a commodity date back to the first use', () => {
		expect(openCommodities('2026-06-01 commodity CAD\n', new Map([['CAD', '2026-01-15']]))).toBe(
			'2026-01-15 commodity CAD\n'
		);
	});

	it('does not open an account twice when the file uses CRLF line endings', () => {
		const text = '2026-12-09 open Liabilities:Card CAD\r\n2026-12-09 commodity CAD\r\n';
		expect(openAccounts(text, uses([['Liabilities:Card', '2026-12-09', ['CAD']]]))).toBeNull();
		expect(openCommodities(text, new Map([['CAD', '2026-12-09']]))).toBeNull();
	});

	it('leaves a commodity that is early enough alone', () => {
		expect(openCommodities('2024-01-01 commodity CAD\n', new Map([['CAD', '2026-12-01']]))).toBeNull();
	});
});
