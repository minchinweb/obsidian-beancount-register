---
date: 2026-11-30
tags: [literature-review, beancount, parser]
---

# Beancount parser libraries: comparison

Question: which JavaScript/TypeScript Beancount parser should the register plugin use to read fence bodies?

## Candidates

| | thomaszdxsn `packages/beancount-parser` | npm `beancount` (node-beancount) | npm `@zuccs/beancount-lite` | npm `tree-sitter-beancount` |
|---|---|---|---|---|
| Version | 0.0.0 (private workspace, not on npm) | 0.2.7 | 0.1.0 | 2.5.1 |
| Licence | MIT (repo `LICENSE`) | ISC | MIT | MIT |
| Last change | 2026-10-14 (repo) | 2026-05-06 (npm) | 2026-01-31 (npm) | 2026-03-21 (npm) |
| Approach | ANTLR4 grammar (`Beancount.g4`, 402 lines) plus a hand-written fast path | Line/fragment splitting with regular expressions (`genericParse`, `patterns`) | Hand-written subset | Tree-sitter grammar with native bindings |
| Runtime deps | `antlr4ng` 3.0.16 | none on the parse path (`@js-temporal/polyfill` is declared; not checked whether the parse path uses it) | none | `node-addon-api`, `node-gyp-build`, `tar-fs` |
| Tests | ~71 test cases across 8 files (bun) | ~540 test cases across 53 test files | not checked | not checked |
| Directives | Full grammar (not checked item by item) | All listed in README: transactions, open/close, balance, pad, note, document, price, event, query, custom, commodity, include, option, plugin, pushtag/poptag | Transactions, open/close, balance, and a subset (no pad, no price or cost) | Syntax tree, not a data model |
| Costs, prices, `@` | Yes (`Cost`, `PriceAnnotation` in model) | Yes (README: costs and price annotations) | No | Syntax only |
| Error behaviour | Throws `BeancountSyntaxError` with a list of errors, each with line and column | Throws `BeancountParseError` on the first bad fragment; no recovery | Returns validation errors; parse behaviour not checked | Error nodes in the tree; not checked |
| Mobile / browser | Not checked (pure TS plus antlr4ng) | README: works in browsers and other runtimes | README: Cloudflare Workers, no filesystem | Native bindings; unsuitable for Obsidian mobile |
| Serialises back to text | Not checked | Yes (`toFormattedString`, round-trip) | `formatTransaction` only | No |
| Used by a working plugin | Yes: the thomaszdxsn Obsidian plugin | Not checked | Not checked | Used by beancount-language-server (per search result) |

## Findings

### thomaszdxsn `packages/beancount-parser`

- Full grammar, with error messages that give line and column (`line` 1-based, `column` 0-based).
- The README says `parse()` never returns a partially recovered file. Any error throws, so the plugin parses each entry on its own when it needs partial results. The fold code in `transaction-fold.ts` does this.
- Private workspace package. To use it we'd copy it in (MIT, keep the licence notice) and add `antlr4ng`. The generated parser is about 176 KB on disk; the runtime size was not measured.
- Smaller test suite than node-beancount, but it covers the grammar and a visitor.

### npm `beancount` (node-beancount)

- Broadest directive coverage and a larger test suite. It can also write files back out with aligned columns.
- Its parse is line-based regular expressions. `parse()` throws on the first bad fragment, so one half-typed transaction stops the whole block. A live editor needs per-entry parsing for this.
- The package is 0.x and was last published in May 2026. It has one listed maintainer.
- Platform-agnostic, so it would also work on mobile.

### npm `@zuccs/beancount-lite`

- Small and dependency-free, but it leaves out pad, prices and costs by design.
- Not enough for a general-purpose ledger display, though it could be enough for plain transactions.

### npm `tree-sitter-beancount`

- Native bindings, so it is out for Obsidian mobile.
- Good for incremental editing, but the data model is a syntax tree, so we would write the extraction ourselves.
- Not evaluated further.

## Not checked

- Whether the thomaszdxsn grammar handles every directive; only the README and grammar size were read.
- Whether node-beancount's parse path actually needs `@js-temporal/polyfill`.
- Bundle sizes after bundling for Obsidian.
- Performance on large blocks. Neither parser was benchmarked.
## rustledger WASM bindings (`@rustledger/wasm` 0.24.0)

- **Licence: GPL-3.0-only.** Every other candidate is MIT or ISC. Bundling this package into a distributed Obsidian plugin would almost certainly make the whole plugin GPL-3.0. Confirm with a lawyer before relying on it.
- **Size:** 4.5 MB `.wasm` file. Parsing and queries run in WebAssembly, so no native binaries.
- **Loading:** the loader can take raw bytes through `initSync`, so the plugin can read the file from its own folder rather than fetch a URL. Loading path tested in Node only.
- **Error recovery (tested in Node 26 with `initSync`):**
  - Good input returns 3 directives and no errors.
  - One unterminated string (`"Half typed`) followed by a good entry: the entries before it survive, but the unterminated header absorbs the lines after it and becomes a bogus transaction with a multi-line narration. The entry after it (`Lunch`) is lost. Errors carry line and column.
  - So recovery is partial. Per-entry splitting would still be needed.
- **Mobile:** not tested. WebAssembly is available in mobile webviews, but the 4.5 MB module and its memory use on a phone are unmeasured. The package does not mention mobile.
- **Scope:** also covers BQL queries, formatting and multi-file includes, which we don't need for display.

## Recommendation

For the register display, the deciding factor is error tolerance, not coverage. Both full parsers throw on any error, so the plugin needs per-entry parsing whichever one it uses. The thomaszdxsn parser has the better error reporting and is already used by a plugin that solves the same per-entry problem, so it is the stronger fit. node-beancount is the better choice if we want directive coverage beyond transactions or want to write files back out.

Status: done. The parser is vendored at `vendor/beancount-parser` (upstream commit `5d0bd79`, MIT, see its `VENDORED.md`). The register parses one entry at a time, so a broken entry no longer hides the others.
