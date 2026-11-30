---
date: 2026-11-30
tags: [literature-review, obsidian, beancount]
---

# pranjulsingh/obsidian-flat-financing

**Repo:** https://github.com/pranjulsingh/obsidian-flat-financing (MIT, v1.3.1, commit `28199de`)
**Local clone:** not kept in the repo. Shallow clone made in the session scratchpad.
**Code read:** `src/modals.ts` (add, edit and delete transaction), `src/file_utils.ts` (read and write the `.bean` file), `src/ledger.ts` (parser). `src/dashboard.ts` not read. Tests not run.

## What it does

- **Form-based entry.** `AddTransactionModal` shows Date, Type (Expense / Income / Transfer), Description, Tags, Amount, Source account and Target account. The user never types Beancount syntax.
- **Account suggestions.** Source and target fields use `AccountSuggest`, fed by `getAccounts()`. That reads every `open` directive from the ledger file each time the modal opens, so the list is current.
- **Sign handling in one place.** The form takes an unsigned amount. Code builds the two postings from the Type:
  - Expense: target `+amt`, source `-amt`.
  - Income: source `+amt`, target `-amt`.
  - Transfer: same as Expense.
- **Auto-open for new accounts.** Any account not in the list gets an `open` directive dated the transaction date, written in the same append.
- **Edit and delete by line range.** The parser records `lineStart` and `lineEnd` for each transaction. Edit replaces that range; delete removes it. Edit infers Type from account prefixes (`Expenses*` means Expense, `Income*` plus `Assets*` means Income, otherwise Transfer).
- **Writes through the vault.** `appendToBeancountFile`, `prependAccountToBeancountFile`, `replaceTransactionBlock` and `deleteTransactionBlock` all call `vault.read` then `vault.modify` or `vault.append` on the file. Account opens are inserted after a `; Created` header line when present.
- **Parser.** Regex and split based. Reads `open`, `pad`, `balance` and transactions with `*` or `!` flags. Tags come from `#tag`. Postings are indented lines of `Account amount CURRENCY`. Pad and balance handling is partial (the code says so).

## What it doesn't do (or does badly)

- **Input is not validated or escaped.**
  - Description goes into `"${this.description}"` as-is, so a `"` in the text breaks the line.
  - Amount is parsed with `parseFloat` and then written as `-${amountNum}`. Typing `-5` produces `--5`, which is invalid Beancount.
  - Dates are free text, with no format check.
  - Account names are not checked against Beancount's rules.
- **Currency comes from settings.** One `currencySymbol` is used for every posting. Multi-currency is not supported.
- **Edit and delete trust stale line numbers.** The line range is captured at parse time. If the file changes between opening the modal and saving, the wrong lines are replaced or removed. No check confirms the range still holds the same transaction.
- **Edit ignores some postings.** It keeps only the first source and first target. Multi-posting transactions come back as two-leg entries.
- **No write-back to notes.** Everything goes to one `.bean` file, which is the opposite of this project's model (transactions live in note fences).
- **No conflict handling.** `vault.modify` replaces the whole file. A concurrent edit in another pane is lost.
- **Tests.** `tests/ledger.test.ts` covers the parser. The write paths in `modals.ts` and `file_utils.ts` have no tests.

## Relevance to this project

This plugin renders fenced `beancount` blocks in notes (`src/main.ts`, `src/parse.ts`, `src/render.ts`). It has no entry UI. The thomaszdxsn review already names the gap as "no write-back from notes." Flat-financing shows one way to fill that gap. Its add-entry approach fits, with changes:

**Worth borrowing**

1. **A form that builds postings from a Type.** Keep Expense / Income / Transfer and do the sign arithmetic in one function. Give it a unit test for each Type.
2. **Account suggestions from the vault.** Our parser already sees `open` directives in the text, and the thomaszdxsn index covers accounts across notes. Reuse that index rather than reading the file again.
3. **Auto-open for new accounts** dated with the transaction. Useful, but only if the account is not already open in the same ledger.

**Change before borrowing**

4. **Write target.** Flat-financing writes a separate `.bean` file. For us the natural target is the fence in the active note, so insert with `editor.replaceRange` or similar through the active editor. Do not use `vault.modify` on the note: it can overwrite unsaved editor content. Confirm this against the current Obsidian API before building.
5. **Edit and delete by range.** Do not store raw line numbers. Use the section info that Obsidian gives the code block processor (`getSectionInfo`) to get the fence's line range when the action runs. Check the API signature first.
6. **Sign and quote handling.** Accept only a positive decimal amount (regex), and escape `"` and `\` in narration. Write the sign from the Type, never by concatenating a string.
7. **Keep multi-posting and multi-currency out of the first version.** Flat-financing shows where the simple form breaks.

**Do not borrow**

- Its parser. `src/parse.ts` here already handles more of the grammar (flags, links, comments, metadata lines) and is covered by tests.
- Its dashboard approach (1,882 lines in one file). Out of scope for this project's goal.

## Open questions

- Whether Obsidian's `MarkdownPostProcessorContext.getSectionInfo` gives a reliable line range for fences inside list items or callouts. Not checked here.
- Whether `editor.replaceRange` from a command or button is the right write path for a fence that is not in the active pane. Needs a prototype.
- Whether the Income branch's sign convention is right. Its code comment says "Asset positive, Income negative", but the branch puts `+` on the field labelled Source and `-` on Target. The form does not say which field should hold the income account, so the user's choice decides the sign. Check against a real Beancount file before copying.
- Test coverage: run `tests/ledger.test.ts` to see whether it passes on the current commit. Not done.
