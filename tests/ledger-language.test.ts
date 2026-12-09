import { describe, expect, it } from 'vitest';
import { markLine } from '../src/ledger-language';

/** The marked text and its kind, in order. */
function marked(line: string): [string, string][] {
	return markLine(line, 0).map((mark) => [line.slice(mark.from, mark.to), mark.kind]);
}

describe('markLine', () => {
	it('marks each coloured token and leaves plain text unmarked', () => {
		expect(marked('2026-12-09 * "Lunch" #food')).toEqual([
			['2026-12-09', 'date'],
			['*', 'flag'],
			['"Lunch"', 'string'],
			['#food', 'tag'],
		]);
	});

	it('marks a posting', () => {
		expect(marked('  Expenses:Food  9.50 CAD')).toEqual([
			['Expenses:Food', 'account'],
			['9.50', 'number'],
			['CAD', 'currency'],
		]);
	});

	it('offsets marks by the line start in the document', () => {
		const marks = markLine('2026-01-01 open Assets:Cash', 100);
		expect(marks[0]).toEqual({ from: 100, to: 110, kind: 'date' });
		expect(marks[2]).toEqual({ from: 116, to: 127, kind: 'account' });
	});
});
