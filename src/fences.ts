/**
 * Finds `beancount` / `bean` fenced code blocks in markdown text, following
 * CommonMark: an opener is 0–3 spaces, then 3+ backticks or tildes; the
 * closer uses the same character with at least as many. Non-ledger fences
 * are skipped whole, so a ```bean example inside another fence is not a ledger.
 */

export interface LedgerFence {
	/** 0-based line of the opening fence. */
	openLine: number;
	/** 0-based line of the closing fence, or the last line when unclosed. */
	closeLine: number;
	/** Body lines with the opener's indent removed (at most that many spaces). */
	body: string[];
}

const OPEN_RE = /^( {0,3})(`{3,}|~{3,})[ \t]*(.*)$/;
const LEDGER_INFO_RE = /^(beancount|bean)(?:[ \t]|$)/i;

function closingFence(line: string, marker: string, minLength: number): boolean {
	const close = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
	return close !== null && close[1][0] === marker && close[1].length >= minLength;
}

export function findLedgerFences(lines: readonly string[]): LedgerFence[] {
	const fences: LedgerFence[] = [];
	let i = 0;
	while (i < lines.length) {
		const open = OPEN_RE.exec(lines[i]);
		// A backtick fence's info string may not contain a backtick.
		if (!open || (open[2][0] === '`' && open[3].includes('`'))) {
			i += 1;
			continue;
		}
		const marker = open[2][0];
		const minLength = open[2].length;
		const indent = open[1].length;

		let j = i + 1;
		while (j < lines.length && !closingFence(lines[j], marker, minLength)) j += 1;

		if (LEDGER_INFO_RE.test(open[3])) {
			const body = lines.slice(i + 1, j).map((line) => {
				let start = 0;
				while (start < indent && line[start] === ' ') start += 1;
				return line.slice(start);
			});
			fences.push({
				openLine: i,
				closeLine: j < lines.length ? j : lines.length - 1,
				body,
			});
		}
		// j is the closing line (or past the end); resume after it.
		i = j + 1;
	}
	return fences;
}
