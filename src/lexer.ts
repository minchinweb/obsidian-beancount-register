// Pure logic only: no Obsidian or CodeMirror imports, so the tests can load it.
//
// A line-by-line lexer for Beancount syntax. Every line is split into spans that cover it exactly,
// so the spans can be painted back over the text. Token kinds follow the names used by the
// Beancount grammar of thomaszdxsn's plugin, so the two projects' styles line up.

export type TokenKind =
	| 'comment'
	| 'date'
	| 'flag'
	| 'directive'
	| 'key'
	| 'account'
	| 'number'
	| 'currency'
	| 'string'
	| 'tag'
	| 'link'
	| 'keyword'
	| 'punct'
	| 'text';

export interface Span {
	/** Offset of the first character within the line. */
	from: number;
	/** Offset just past the last character. */
	to: number;
	kind: TokenKind;
}

const DIRECTIVES = new Set([
	'open',
	'close',
	'commodity',
	'balance',
	'pad',
	'note',
	'document',
	'price',
	'event',
	'query',
	'custom',
	'option',
	'plugin',
	'include',
	'pushtag',
	'poptag',
	'pushmeta',
	'popmeta',
]);

const DATE_RE = /\d{4}[-/]\d{2}[-/]\d{2}(?![\w-])/y;
const SPACE_RE = /\s+/y;
const FLAG_RE = /txn(?![\w-])|[*!&#?]/y;
const WORD_RE = /[A-Za-z_][\w-]*/y;
const KEY_RE = /[a-z][\w-]*:/y;
const STRING_RE = /"(?:[^"\\]|\\.)*"?/y;
const ACCOUNT_RE = /[A-Z][A-Za-z0-9-]*(?::[A-Za-z0-9][A-Za-z0-9-]*)+/y;
const TAG_RE = /#[\w/.-]+/y;
const LINK_RE = /\^[\w/.-]+/y;
const NUMBER_RE = /[-+]?\d[\d,]*(?:\.\d*)?/y;
const BOOL_RE = /(?:TRUE|FALSE)(?![A-Za-z0-9])/y;
const CURRENCY_RE = /[A-Z][A-Z0-9'._-]*(?![A-Za-z0-9])/y;
const PUNCT_RE = /@@|@|\{\{|\}\}|[,{}~]/y;

/** Token patterns, tried in this order after the header and metadata-key checks. */
const TOKENS: [RegExp, TokenKind][] = [
	[STRING_RE, 'string'],
	[ACCOUNT_RE, 'account'],
	[TAG_RE, 'tag'],
	[LINK_RE, 'link'],
	[BOOL_RE, 'keyword'],
	[NUMBER_RE, 'number'],
	[CURRENCY_RE, 'currency'],
	[PUNCT_RE, 'punct'],
	[WORD_RE, 'text'],
];

function matchAt(re: RegExp, line: string, pos: number): string | null {
	re.lastIndex = pos;
	const match = re.exec(line);
	return match ? match[0] : null;
}

/** Spans for one line, in order, covering the whole line. Adjacent spans of one kind are merged. */
export function tokenizeLine(line: string): Span[] {
	const spans: Span[] = [];
	const push = (from: number, to: number, kind: TokenKind): void => {
		if (to <= from) return;
		const last = spans[spans.length - 1];
		if (last && last.kind === kind && last.to === from) {
			last.to = to;
		} else {
			spans.push({ from, to, kind });
		}
	};

	if (line.startsWith(';')) {
		push(0, line.length, 'comment');
		return spans;
	}

	// A date at column 0 starts a directive or transaction header.
	const date = matchAt(DATE_RE, line, 0);
	let pos = 0;
	let headerPending = false;
	if (date) {
		push(0, date.length, 'date');
		pos = date.length;
		headerPending = true;
	}
	const indent = /^[ \t]*/.exec(line)?.[0].length ?? 0;

	while (pos < line.length) {
		const space = matchAt(SPACE_RE, line, pos);
		if (space) {
			push(pos, pos + space.length, 'text');
			pos += space.length;
			continue;
		}

		if (line[pos] === ';') {
			push(pos, line.length, 'comment');
			break;
		}

		if (headerPending) {
			headerPending = false;
			const word = matchAt(WORD_RE, line, pos);
			if (word && DIRECTIVES.has(word)) {
				push(pos, pos + word.length, 'directive');
				pos += word.length;
				continue;
			}
			const flag = matchAt(FLAG_RE, line, pos);
			if (flag) {
				push(pos, pos + flag.length, 'flag');
				pos += flag.length;
				continue;
			}
		}

		// A metadata key, such as `  id:`, is the first word of an indented line.
		if (indent > 0 && pos === indent) {
			const key = matchAt(KEY_RE, line, pos);
			if (key) {
				push(pos, pos + key.length, 'key');
				pos += key.length;
				continue;
			}
		}

		let matched = false;
		for (const [re, kind] of TOKENS) {
			const text = matchAt(re, line, pos);
			if (text) {
				push(pos, pos + text.length, kind);
				pos += text.length;
				matched = true;
				break;
			}
		}
		if (!matched) {
			// Anything else is one character of plain text.
			push(pos, pos + 1, 'text');
			pos += 1;
		}
	}

	return spans;
}

/** Spans for every line of a document. */
export function tokenizeText(text: string): Span[][] {
	return text.split('\n').map(tokenizeLine);
}
