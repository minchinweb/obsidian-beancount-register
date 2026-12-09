import { describe, expect, it } from 'vitest';
import { parseBlock } from '../src/parse';
import { breakableAccount, groupRegisters, renderRegister } from '../src/render';

/** Minimal stand-in for the Obsidian `createEl` helper, enough to inspect the table. */
class FakeEl {
	children: FakeEl[] = [];
	text: string;
	cls: string;
	rowSpan = 1;
	constructor(
		readonly tag: string,
		opts: { text?: string; cls?: string } = {}
	) {
		this.text = opts.text ?? '';
		this.cls = opts.cls ?? '';
	}
	createEl(tag: string, opts: { text?: string; cls?: string } = {}): FakeEl {
		const child = new FakeEl(tag, opts);
		this.children.push(child);
		return child;
	}
	empty(): void {
		this.children = [];
	}
}

const PARIS = `2024-09-26 * "Airbnb Payments" "Paris Trip" #ParisTrip
  Liabilities:CreditCard:MyBank                    -200 EUR
  Expenses:Travel:Accomodation

2024-09-26 * "Corner Cafe" "Breakfast"
  Assets:PocketCash:EUR                    -0.70 EUR
  Expenses:Travel:Food`;

function render(source: string): FakeEl {
	const container = new FakeEl('div');
	renderRegister(parseBlock(source), container as unknown as HTMLElement);
	return container;
}

/** One wrapper per register, in order. */
function blocksOf(container: FakeEl): FakeEl[] {
	return container.children.filter((child) => child.cls === 'bc-block');
}

/** Register tables, in order: one inside each register's wrapper. */
function tablesOf(container: FakeEl): FakeEl[] {
	return blocksOf(container).map((block) => {
		const table = block.children.find((child) => child.tag === 'table');
		if (!table) throw new Error('register has no table');
		return table;
	});
}

/** The title bar of the nth register, or undefined when there is none. */
function titleBefore(container: FakeEl, index: number): FakeEl | undefined {
	const first = blocksOf(container)[index]?.children[0];
	return first?.cls === 'bc-title' ? first : undefined;
}

function bodyRows(container: FakeEl, index = 0): FakeEl[] {
	return tablesOf(container)[index].children[1].children;
}

describe('renderRegister', () => {
	it('draws a header with the register columns', () => {
		const headerRow = tablesOf(render(PARIS))[0].children[0].children[0];
		expect(headerRow.children.map((th) => th.text)).toEqual([
			'Date',
			'Payee',
			'Account',
			'Memo',
			'Debit',
			'*',
			'Credit',
			'Balance',
		]);
	});

	it('draws one register per transaction when the transactions share no account', () => {
		const container = render(PARIS);
		expect(tablesOf(container)).toHaveLength(2);
		expect(titleBefore(container, 0)?.children.map((s) => s.text)).toEqual(['Liabilities:CreditCard:MyBank', 'EUR']);
		expect(titleBefore(container, 1)?.children.map((s) => s.text)).toEqual(['Assets:PocketCash:EUR', 'EUR']);
	});

	it('draws each two-posting transaction on one row, with its header cells', () => {
		const container = render(PARIS);
		// The register account's posting becomes the amount, so each transaction is one row.
		const [airbnb] = bodyRows(container, 0);
		expect(airbnb.children[0]).toMatchObject({ text: '2024-09-26', rowSpan: 1 });
		expect(airbnb.children[1]).toMatchObject({ text: 'Airbnb Payments' });
		const [cafe] = bodyRows(container, 1);
		expect(cafe.children[1]).toMatchObject({ text: 'Corner Cafe' });
	});

	it('spans the header cells across rows when a transaction has several other accounts', () => {
		const container = render(
			'2024-01-02 * "Shop" "Groceries"\n  Assets:Cash  -30 USD\n  Expenses:Food  20 USD\n  Expenses:Household  10 USD'
		);
		const rows = bodyRows(container);
		expect(rows).toHaveLength(2);
		expect(rows[0].children[0]).toMatchObject({ text: '2024-01-02', rowSpan: 2 });
		expect(rows[0].children[2].text).toBe(breakableAccount('Expenses:Food'));
		expect(rows[1].children).toHaveLength(4);
		expect(rows[1].children[0].text).toBe(breakableAccount('Expenses:Household'));
	});

	it('shows each posting note in its row and the narration in a footer when there are line notes', () => {
		const container = render(
			[
				'2026-01-01 * "" "Sample trip"',
				'    Assets:Vehicle:Odometer  -1,000 KM  ; start reading',
				'    Assets:Vehicle:Odometer   1,012 KM  ; mid-point reading',
				'    Assets:Vehicle:Odometer      14 KM  ; assumed return distance',
				'    Equity:Odometer',
			].join('\n')
		);
		const rows = bodyRows(container);
		expect(rows).toHaveLength(4);
		// The first row also holds the spanned Date and Payee, so its Memo is at index 3 and its Debit at 4.
		expect(rows[0].children[3].text).toBe('start reading');
		expect(rows[0].children[4].text).toBe('1000');
		// Later rows start at the Account cell: Account 0, Memo 1, Debit 2, Credit 3.
		expect(rows[1].children[1].text).toBe('mid-point reading');
		expect(rows[1].children[2].text).toBe('');
		expect(rows[1].children[3].text).toBe('1012');
		expect(rows[2].children[1].text).toBe('assumed return distance');
		expect(rows[2].children[3].text).toBe('14');
		// The footer is the last row, and spans the table with the narration.
		expect(rows[3].cls).toBe('bc-txn-footer');
		expect(rows[3].children).toHaveLength(1);
		expect(rows[3].children[0].text).toBe('Sample trip');
		expect(rows[3].children[0].colSpan).toBe(8);
	});

	it('adds counterpart notes as footer lines under the narration', () => {
		const container = render(
			[
				'2026-01-01 * "" "Sample trip"',
				'    Assets:Vehicle:Odometer  -1,000 KM  ; start reading',
				'    Assets:Vehicle:Odometer   1,012 KM',
				'    Equity:Odometer                    ; balancing entry',
			].join('\n')
		);
		const rows = bodyRows(container);
		expect(rows).toHaveLength(4);
		expect(rows[0].children[3].text).toBe('start reading');
		expect(rows[1].children[1].text).toBe('');
		expect(rows[2].cls).toBe('bc-txn-footer');
		expect(rows[2].children[0].text).toBe('Sample trip');
		expect(rows[3].cls).toBe('bc-txn-footer');
		expect(rows[3].children[0].text).toBe('Equity:Odometer: balancing entry');
	});

	it('keeps the narration spanned in the Memo cell when no posting has a note', () => {
		const container = render('2024-01-02 * "Shop" "Books"\n  Liabilities:Card  -20 USD\n  Expenses:Books     20 USD');
		const rows = bodyRows(container);
		// Two postings on different accounts make one row, as before.
		expect(rows).toHaveLength(1);
		expect(rows[0].children[3]).toMatchObject({ text: 'Books', rowSpan: 1 });
		expect(bodyRows(container).some((row) => row.cls === 'bc-txn-footer')).toBe(false);
	});

	it('gives each posting on the register account its own row and amount', () => {
		const container = render(
			[
				'2026-01-01 * "" "Sample trip"',
				'    Assets:Vehicle:Odometer  -1,000 KM',
				'    Assets:Vehicle:Odometer   1,012 KM',
				'    Assets:Vehicle:Odometer      14 KM',
				'    Equity:Odometer',
			].join('\n')
		);
		const rows = bodyRows(container);
		expect(rows).toHaveLength(3);
		// The first row also carries the spanned Date, Payee and Memo cells, so its Debit and Credit sit further along.
		expect(rows[0].children[4].text).toBe('1000');
		expect(rows[0].children[6].text).toBe('');
		expect(rows[0].children[2].text).toBe(breakableAccount('Equity:Odometer'));
		// Rows after the first have no spanned cells, so the account is at index 0 and the amounts at 1 and 2.
		expect(rows[1].children[0].text).toBe(breakableAccount('Equity:Odometer'));
		expect(rows[1].children[1].text).toBe('');
		expect(rows[1].children[2].text).toBe('1012');
		expect(rows[2].children[0].text).toBe(breakableAccount('Equity:Odometer'));
		expect(rows[2].children[1].text).toBe('');
		expect(rows[2].children[2].text).toBe('14');
	});

	it('puts a negative amount from the register account in Debit, as a positive number', () => {
		const container = render(PARIS);
		const [airbnb] = bodyRows(container, 0);
		expect(airbnb.children[2].text).toBe(breakableAccount('Expenses:Travel:Accomodation'));
		expect(airbnb.children[4].text).toBe('200');
		expect(airbnb.children[6].text).toBe('');
		const [cafe] = bodyRows(container, 1);
		expect(cafe.children[2].text).toBe(breakableAccount('Expenses:Travel:Food'));
		expect(cafe.children[4].text).toBe('0.70');
		expect(cafe.children[6].text).toBe('');
	});

	it('shows the inferred amount on the register account when it has none written', () => {
		const container = render(
			'2026-12-01 * "Groceries" "Weekly shop"\n  Expenses:Food  54.20 USD\n  Assets:Checking\n\n2026-12-02 * "Lunch"\n  Expenses:Food  9.50 USD\n  Assets:Checking'
		);
		expect(titleBefore(container, 0)?.children.map((s) => s.text)).toEqual(['Assets:Checking', 'USD']);
		const rows = bodyRows(container);
		expect(rows[0].children[4].text).toBe('54.20');
		expect(rows[1].children[4].text).toBe('9.50');
	});

	it('puts a positive amount from the register account in Credit', () => {
		const container = render('2024-01-02 * "Pay"\n  Assets:Bank  500 USD\n  Income:Salary');
		const [row] = bodyRows(container);
		expect(row.children[4].text).toBe('');
		expect(row.children[6].text).toBe('500');
	});

	it('shows the currency on each amount when currencies are mixed', () => {
		const container = render(
			'2024-01-02 * "a"\n  Expenses:X  1 USD\n  Income:Pay  -1 USD\n\n2024-01-03 * "b"\n  Expenses:X  -2 EUR\n  Income:Pay  2 EUR'
		);
		// Both transactions share Expenses:X and Income:Pay; neither is a balance-sheet account, so the file order decides.
		expect(titleBefore(container, 0)?.children.map((s) => s.text)).toEqual(['Expenses:X', '']);
		const rows = bodyRows(container);
		expect(rows[0].children[6].text).toBe('1 USD');
		expect(rows[1].children[4].text).toBe('2 EUR');
	});

	it('names the shared account in one register and shows the other accounts per row', () => {
		const container = render(
			[
				'2024-01-02 * "Shop" "Books"',
				'  Liabilities:Card  -20 USD',
				'  Expenses:Books     20 USD',
				'',
				'2024-01-03 * "Shop" "Pens"',
				'  Expenses:Pens       5 USD',
				'  Liabilities:Card   -5 USD',
			].join('\n')
		);
		expect(tablesOf(container)).toHaveLength(1);
		expect(titleBefore(container, 0)?.children.map((s) => s.text)).toEqual(['Liabilities:Card', 'USD']);
		const rows = bodyRows(container);
		// One row per transaction: the other account, and the register account's amount.
		expect(rows).toHaveLength(2);
		expect(rows[0].children[2].text).toBe(breakableAccount('Expenses:Books'));
		expect(rows[0].children[4].text).toBe('20');
		expect(rows[1].children[2].text).toBe(breakableAccount('Expenses:Pens'));
		expect(rows[1].children[4].text).toBe('5');
	});

	it('shows each counterpart amount and memo on its own row instead of the total', () => {
		const container = render(
			[
				'2026-12-09 * "Coffee Shop" "Lunch with a friend"',
				'  Expenses:Food  11.25 CAD',
				'  Expenses:Food  1.77 CAD  ; tip',
				'  Expenses:Tax   0.56 CAD',
				'  Liabilities:Card',
			].join('\n')
		);
		expect(titleBefore(container, 0)?.children.map((s) => s.text)).toEqual(['Liabilities:Card', 'CAD']);
		const rows = bodyRows(container);
		expect(rows).toHaveLength(4);
		expect(rows[0].children[2].text).toBe(breakableAccount('Expenses:Food'));
		expect(rows[0].children[3].text).toBe('');
		expect(rows[0].children[4].text).toBe('11.25');
		expect(rows[1].children[0].text).toBe(breakableAccount('Expenses:Food'));
		expect(rows[1].children[1].text).toBe('tip');
		expect(rows[1].children[2].text).toBe('1.77');
		expect(rows[2].children[0].text).toBe(breakableAccount('Expenses:Tax'));
		expect(rows[2].children[2].text).toBe('0.56');
		expect(rows[3].cls).toBe('bc-txn-footer');
		expect(rows[3].children[0].text).toBe('Lunch with a friend');
	});

	it('leaves the Balance column empty for now', () => {
		const container = render(PARIS);
		for (const index of [0, 1]) {
			for (const row of bodyRows(container, index)) {
				expect(row.children[row.children.length - 1].text).toBe('');
			}
		}
	});

	it('lists unparsed lines below the registers', () => {
		const container = render('2024-01-01 open Assets:Cash USD\n2024-01-02 * "x"\n  Expenses:X  1 USD');
		const notes = container.children[container.children.length - 1];
		expect(notes.cls).toBe('bc-error');
		expect(notes.children.map((c) => c.text)).toEqual([
			'Not shown in the register:',
			'line 1: 2024-01-01 open Assets:Cash USD',
		]);
	});

	it('empties the container before drawing', () => {
		const container = new FakeEl('div');
		renderRegister(parseBlock(PARIS), container as unknown as HTMLElement);
		renderRegister(parseBlock(PARIS), container as unknown as HTMLElement);
		// Two registers, each wrapped with a title bar and a table; nothing from the first draw.
		expect(container.children.map((c) => c.cls)).toEqual(['bc-block', 'bc-block']);
		expect(blocksOf(container).map((b) => b.children.map((c) => c.tag))).toEqual([
			['div', 'table'],
			['div', 'table'],
		]);
	});
});

describe('groupRegisters', () => {
	it('puts transactions that share an account in one register, named by that account', () => {
		const { transactions } = parseBlock(
			'2024-01-02 * "a"\n  Expenses:A  1 USD\n  Assets:Cash\n\n2024-01-03 * "b"\n  Expenses:B  2 USD\n  Assets:Cash'
		);
		const registers = groupRegisters(transactions);
		expect(registers.map((r) => r.account)).toEqual(['Assets:Cash']);
		expect(registers[0].transactions).toHaveLength(2);
	});

	it('takes the first account in the file on a tie between expenses', () => {
		const { transactions } = parseBlock('2024-01-02 * "a"\n  Expenses:A  1 USD\n  Expenses:B');
		expect(groupRegisters(transactions).map((r) => r.account)).toEqual(['Expenses:A']);
	});

	it('prefers an Assets or Liabilities account over Expenses on a tie', () => {
		const { transactions } = parseBlock('2024-01-02 * "a"\n  Expenses:Food  1 USD\n  Assets:Cash\n  Income:Pay  -1 USD');
		expect(groupRegisters(transactions).map((r) => r.account)).toEqual(['Assets:Cash']);
	});

	it('prefers Liabilities over Expenses on a tie, and keeps file order between two balance-sheet accounts', () => {
		const { transactions } = parseBlock(
			'2024-01-02 * "a"\n  Expenses:Food  1 USD\n  Liabilities:Card\n\n2024-01-03 * "b"\n  Assets:Bank  2 USD\n  Expenses:Misc'
		);
		// Expenses:Food, Liabilities:Card and Assets:Bank each appear once; Liabilities:Card comes first in the file among balance-sheet accounts.
		expect(groupRegisters(transactions).map((r) => r.account)).toEqual(['Liabilities:Card', 'Assets:Bank']);
	});
});
