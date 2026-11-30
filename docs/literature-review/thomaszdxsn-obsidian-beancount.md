---
date: 2026-11-30
tags: [literature-review, obsidian, beancount]
---

# thomaszdxsn/obsidian-beancount

**Repo:** https://github.com/thomaszdxsn/obsidian-beancount
**Local clone:** `D:\Code\obsidian-beancount-thomaszdxsn` (commit `5d0bd79`)
**Code read:** `apps/obsidian-plugin/` (`fences.ts`, `ledger-index.ts`, `report-view.ts`, `balances.ts`, `README.md`). Tests were not run.

## What it does

- **Reads transactions from notes.** Any `.md` file can hold Beancount in fenced blocks whose info string is `beancount` or `bean` (0–3 spaces of indent, 3+ backticks or tildes). Daily notes are handled the same way as any other note.
- **Indexes all notes.** `ledger-index.ts` reads every text file in the vault, including notes, and keeps accounts, payees, tags, links, commodities, payee templates and `open`/`close` directives. Completion, hover and templates use this index. Refreshes on create, modify, rename and delete.
- **Shows account balances for one source.** The report (`report-view.ts`) uses the active note's fences, or the configured `entryLedger`. It runs the same balance computation as for `.bean` files and follows `include`.
- **Validates on save.** Fence bodies are copied to a temp `.bean` file, checked with `bean-check`, and errors are mapped back to the fence lines in the note.
- **Edits fences.** Completion, quick fixes, align on save, format ledger, and a `txn` snippet. Changes to note text happen only on user action.
- **Highlights and folds.** Syntax highlighting inside fences, and transaction folding in ledger files and fences.
- **Other features.** Include-link navigation, outline, problems view, Fava integration (runs a local Fava server), and ledger file view.

## What it doesn't do

- **No combined view across notes.** The balance report takes one source. Daily notes are never summed together. The only route to a multi-note view is pointing `entryLedger` at one `.md` file, which makes that single note the whole ledger.
- **Notes aren't part of the ledger.** `include` can't reference a markdown note. Note fences are checked against the entry ledger but are not added to it. Balances and Fava show only the `.bean` files.
- **No daily-note awareness.** No code refers to the daily-notes folder, date format or templates. The plugin treats every `.md` file alike.
- **No rendered transaction view.** It is an editor and checker. Fences keep their raw Beancount text. Nothing in the code produces a formatted card or table for a note's transactions. (`report-view` shows balances, not transactions.)
- **No ledger write-back from notes.** Nothing syncs or exports note transactions into a `.bean` file.

## Open questions

- Whether `apps/obsidian-plugin/README.md` says more about note handling than the root README (not opened).
- Mobile support: not checked. `bean-check` is an external executable, so validation likely needs desktop; not confirmed in the code or docs.
- Behaviour with a large vault: the index re-reads on every modify event. Not measured.

## Relevance to this project

Project goal (from `README.md`): show beancount entries embedded in notes and display them nicely. This plugin covers embedding, validation and editing well. It does not cover the display side, and it has no cross-note totals. Those two gaps are where a new plugin would add value.
