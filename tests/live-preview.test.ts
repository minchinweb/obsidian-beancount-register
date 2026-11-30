import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { buildDecorations } from '../src/live-preview';

const NOTE = '# Day\n```beancount\n2024-01-02 * "Shop" "Books"\n  Expenses:Books  20 USD\n  Assets:Cash\n```\nafter';

function stateWith(doc: string, anchor: number | null = null): EditorState {
	const state = EditorState.create({ doc });
	if (anchor === null) return state;
	return state.update({ selection: EditorSelection.cursor(anchor) }).state;
}

const LIVE = (): boolean => true;

/** Number of replaced ranges (each fence that should show a table). */
function countWidgets(state: EditorState, isLive = LIVE): number {
	let count = 0;
	buildDecorations(state, isLive).between(0, state.doc.length, () => {
		count += 1;
	});
	return count;
}

describe('buildDecorations', () => {
	it('replaces a ledger fence with a widget in Live Preview', () => {
		expect(countWidgets(stateWith(NOTE))).toBe(1);
	});

	it('leaves the source visible when the cursor is inside the fence', () => {
		const insideFence = NOTE.indexOf('Expenses');
		expect(countWidgets(stateWith(NOTE, insideFence))).toBe(0);
	});

	it('shows the source when the selection touches the fence edge', () => {
		const onOpenLine = NOTE.indexOf('```beancount');
		expect(countWidgets(stateWith(NOTE, onOpenLine))).toBe(0);
	});

	it('does nothing outside Live Preview', () => {
		expect(countWidgets(stateWith(NOTE), () => false)).toBe(0);
	});

	it('does nothing for a note without ledger fences', () => {
		expect(countWidgets(stateWith('# Just prose\n```js\nx\n```'))).toBe(0);
	});
});
