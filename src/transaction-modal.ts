import { AbstractInputSuggest, App, Modal } from 'obsidian';
import { ROOT_ACCOUNTS, rankNames, type OpenAccount } from './ledger';
import type { LedgerNames } from './ledger-sync';
import { dropBlankPostings, formatTransaction, validateTransaction, type PostingDraft, type TransactionDraft } from './transaction';

/**
 * Suggests names from a list as the user types. Any other text is still allowed.
 * `detail` adds a second line under a name, when it returns text.
 */
class NameSuggest extends AbstractInputSuggest<string> {
	constructor(
		app: App,
		inputEl: HTMLInputElement,
		private readonly names: readonly string[],
		private readonly detail?: (name: string) => string | null
	) {
		super(app, inputEl);
	}

	getSuggestions(query: string): string[] {
		return rankNames(this.names, query);
	}

	renderSuggestion(name: string, el: HTMLElement): void {
		el.setText(name);
		const text = this.detail?.(name);
		if (text) el.createDiv({ cls: 'bc-suggest-meta', text });
	}

	selectSuggestion(name: string): void {
		this.setValue(name);
		this.close();
	}
}

interface PostingRow {
	row: HTMLElement;
	account: HTMLInputElement;
	amount: HTMLInputElement;
	currency: HTMLInputElement;
	suggests: NameSuggest[];
}

/**
 * Scrolls the nearest scrolling ancestor so `target` is clear of the on-screen keyboard.
 * The visible area is the visual viewport, which shrinks when the keyboard opens.
 */
function keepAboveKeyboard(target: HTMLElement): void {
	const visibleBottom = window.visualViewport ? window.visualViewport.offsetTop + window.visualViewport.height : window.innerHeight;
	const overlap = target.getBoundingClientRect().bottom - (visibleBottom - 16);
	if (overlap <= 0) return;
	let scroller: HTMLElement | null = target.parentElement;
	while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
	if (scroller) scroller.scrollTop += overlap;
}

/** Today's date in the local calendar, as YYYY-MM-DD. */
function today(): string {
	const now = new Date();
	const pad = (n: number) => String(n).padStart(2, '0');
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Form for one transaction. Plain inputs and buttons, so it works on mobile.
 * Calls `onSubmit` with the formatted transaction once it is valid.
 */
export class TransactionModal extends Modal {
	private readonly rows: PostingRow[] = [];
	private readonly accountNames: string[];
	private readonly accountDetail: Map<string, OpenAccount>;
	private dateInput!: HTMLInputElement;
	private flagInput!: HTMLSelectElement;
	private payeeInput!: HTMLInputElement;
	private narrationInput!: HTMLInputElement;
	private errorEl!: HTMLElement;
	private onViewportResize: (() => void) | null = null;

	constructor(
		app: App,
		private readonly names: LedgerNames,
		private readonly onSubmit: (transaction: string) => void
	) {
		super(app);
		// Roots are suggested with a colon, because a root alone is not an account.
		this.accountNames = [...ROOT_ACCOUNTS.map((root) => `${root}:`), ...names.accounts.map((entry) => entry.account)];
		this.accountDetail = new Map(names.accounts.map((entry) => [entry.account, entry]));
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('bc-transaction-form');
		// On mobile the keyboard covers the focused field. Scroll it above the keyboard, and again when the keyboard opens or resizes.
		let focused: HTMLElement | null = null;
		const reveal = () => {
			if (focused) keepAboveKeyboard(focused);
		};
		contentEl.addEventListener('focusin', (event) => {
			focused = event.target instanceof HTMLElement ? event.target : null;
			window.setTimeout(reveal, 100);
			window.setTimeout(reveal, 500);
		});
		this.onViewportResize = reveal;
		window.visualViewport?.addEventListener('resize', reveal);
		this.setTitle('Add transaction');

		const header = contentEl.createDiv({ cls: 'bc-form-row' });
		this.dateInput = header.createEl('input', { type: 'date', value: today() });
		this.flagInput = header.createEl('select');
		this.flagInput.createEl('option', { value: '*', text: 'Cleared (*)' });
		this.flagInput.createEl('option', { value: '!', text: 'Pending (!)' });

		this.payeeInput = contentEl.createEl('input', { type: 'text', placeholder: 'Payee (optional)' });
		this.narrationInput = contentEl.createEl('input', { type: 'text', placeholder: 'Narration' });

		contentEl.createEl('h4', { text: 'Postings' });
		const list = contentEl.createDiv({ cls: 'bc-postings' });
		this.addRow(list);
		this.addRow(list);

		const addButton = contentEl.createEl('button', { text: 'Add posting' });
		addButton.addEventListener('click', () => this.addRow(list));

		this.errorEl = contentEl.createDiv({ cls: 'bc-form-error' });
		this.errorEl.setAttribute('role', 'alert');

		const actions = contentEl.createDiv({ cls: 'bc-form-actions' });
		actions.createEl('button', { text: 'Cancel' }).addEventListener('click', () => this.close());
		const save = actions.createEl('button', { text: 'Add transaction', cls: 'mod-cta' });
		save.addEventListener('click', () => this.submit());
	}

	onClose(): void {
		if (this.onViewportResize) window.visualViewport?.removeEventListener('resize', this.onViewportResize);
		for (const row of this.rows) for (const suggest of row.suggests) suggest.close();
		this.rows.length = 0;
		this.contentEl.empty();
	}

	private addRow(list: HTMLElement): void {
		const row = list.createDiv({ cls: 'bc-posting-row' });
		const account = row.createEl('input', { type: 'text', cls: 'bc-account', placeholder: 'Account' });
		const amount = row.createEl('input', { type: 'text', cls: 'bc-amount', placeholder: 'Amount' });
		amount.setAttribute('inputmode', 'decimal');
		const currency = row.createEl('input', { type: 'text', cls: 'bc-currency', placeholder: 'Currency' });
		const remove = row.createEl('button', { text: '✕', cls: 'bc-remove' });
		remove.setAttribute('aria-label', 'Remove posting');

		const suggests = [
			new NameSuggest(this.app, account, this.accountNames, (name) => {
				const entry = this.accountDetail.get(name);
				if (!entry) return name.endsWith(':') ? 'Add a name after the colon' : null;
				const currencies = entry.currencies.length > 0 ? entry.currencies.join(', ') : 'any currency';
				return `Opened ${entry.date} · ${currencies}`;
			}),
			new NameSuggest(this.app, currency, this.names.currencies),
		];
		const entry: PostingRow = { row, account, amount, currency, suggests };
		this.rows.push(entry);
		remove.addEventListener('click', () => {
			for (const suggest of suggests) suggest.close();
			row.remove();
			this.rows.splice(this.rows.indexOf(entry), 1);
		});
	}

	private readDraft(): TransactionDraft {
		const postings: PostingDraft[] = dropBlankPostings(this.rows.map((entry) => ({
			account: entry.account.value,
			amount: entry.amount.value,
			currency: entry.currency.value,
		})));
		return {
			date: this.dateInput.value,
			flag: this.flagInput.value === '!' ? '!' : '*',
			payee: this.payeeInput.value,
			narration: this.narrationInput.value,
			postings,
		};
	}

	private submit(): void {
		const draft = this.readDraft();
		const errors = validateTransaction(draft);
		if (errors.length > 0) {
			this.errorEl.setText(errors.join(' '));
			return;
		}
		this.onSubmit(formatTransaction(draft));
		this.close();
	}
}
