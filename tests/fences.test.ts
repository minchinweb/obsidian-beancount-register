import { describe, expect, it } from 'vitest';
import { findLedgerFences } from '../src/fences';

const lines = (text: string): string[] => text.split('\n');

describe('findLedgerFences', () => {
	it('finds beancount and bean fences with their body', () => {
		const fences = findLedgerFences(lines('# Day\n```beancount\n2024-01-02 * "a"\n```\ntext\n```bean\n  x\n```'));
		expect(fences).toEqual([
			{ openLine: 1, closeLine: 3, body: ['2024-01-02 * "a"'] },
			{ openLine: 5, closeLine: 7, body: ['  x'] },
		]);
	});

	it('ignores other languages', () => {
		expect(findLedgerFences(lines('```js\nlet x = 1\n```'))).toEqual([]);
	});

	it('skips a ledger-looking example inside another fence', () => {
		const fences = findLedgerFences(lines('````md\n```bean\n2024-01-02 * "a"\n```\n````'));
		expect(fences).toEqual([]);
	});

	it('strips the opener indent from body lines', () => {
		const fences = findLedgerFences(lines('  ```bean\n  2024-01-02 * "a"\n    Expenses:X\n  ```'));
		expect(fences[0].body).toEqual(['2024-01-02 * "a"', '  Expenses:X']);
	});

	it('closes only with the same marker and at least the same length', () => {
		const fences = findLedgerFences(lines('````bean\n```\n~~~~\n````'));
		expect(fences).toEqual([{ openLine: 0, closeLine: 3, body: ['```', '~~~~'] }]);
	});

	it('runs an unclosed fence to the end of the document', () => {
		const fences = findLedgerFences(lines('```bean\n2024-01-02 * "a"'));
		expect(fences).toEqual([{ openLine: 0, closeLine: 1, body: ['2024-01-02 * "a"'] }]);
	});

	it('does not treat a backtick info string containing a backtick as a fence', () => {
		expect(findLedgerFences(lines('```bean `x`\n2024-01-02 * "a"\n```'))).toEqual([]);
	});
});
