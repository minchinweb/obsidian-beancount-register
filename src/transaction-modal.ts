import { AbstractInputSuggest, App, Modal } from 'obsidian';
import { rankAccounts, type OpenAccount } from './ledger';
import { formatTransaction, validateTransaction, type PostingDraft, type TransactionDraft } from './transaction';

/** Suggests opened accounts as the user types, with their open date and currencies. Any other text is still allowed. */
class AccountSuggest extends AbstractInputSuggest<string> {
	private readonly byName: Map<string, OpenAccount>;

	constructor(app: App, inputEl: HTMLInputElement, accounts: readonly OpenAccount[]) {
		super(app, inputEl);
		this.byName = new Map(accounts.map((entry) => [entry.account, entry]));
	}

	getSuggestions(query: string): string[] {
		return rankAccounts([...this.byName.keys()], query);
	}

	renderSuggestion(account: string, el: HTMLElement): void {
		el.setText(account);
		const entry = this.byName.get(account);
		if (!entry) return;
		const currencies = entry.currencies.length > 0 ? entry.currencies.join(', ') : 'any currency';
		el.createDiv({ cls: 'bc-suggest-meta', text: `Opened ${entry.date} · ${currencies}` });
	}

	selectSuggestion(account: string): void {
		this.setValue(account);
		this.close();
	}
}

interface PostingRow {
	row: HTMLElement;
	account: HTMLInputElement;
	amount: HTMLInputElement;
	currency: HTMLInputElement;
	suggest: AccountSuggest;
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
	private dateInput!: HTMLInputElement;
	private flagInput!: HTMLSelectElement;
	private payeeInput!: HTMLInputElement;
	private narrationInput!: HTMLInputElement;
	private errorEl!: HTMLElement;

	constructor(
		app: App,
		private readonly accounts: readonly OpenAccount[],
		private readonly onSubmit: (transaction: string) => void
	) {
		super(app);
	}

	onOpen(): void {
		const { contentEl } = this;
		contentEl.empty();
		contentEl.addClass('bc-transaction-form');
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
		for (const row of this.rows) row.suggest.close();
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

		const entry: PostingRow = { row, account, amount, currency, suggest: new AccountSuggest(this.app, account, this.accounts) };
		this.rows.push(entry);
		remove.addEventListener('click', () => {
			entry.suggest.close();
			row.remove();
			this.rows.splice(this.rows.indexOf(entry), 1);
		});
	}

	private readDraft(): TransactionDraft {
		const postings: PostingDraft[] = this.rows.map((entry) => ({
			account: entry.account.value,
			amount: entry.amount.value,
			currency: entry.currency.value,
		}));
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
