# Start here

This vault tests the Beancount Register plugin. It is committed with the project, so the notes stay the same between runs.

## Setup

1. From the project root, run `npm run build` and then `npm run vault:sync`.
2. In Obsidian, choose **Open folder as vault** and pick `test-vault`.
3. When asked, trust the vault and turn on **Beancount Register** if it is not already on.
4. If the plugin is not listed, reload Obsidian (Ctrl/Cmd+R).

## What to check

For each note, check both views.

- **Reading view** (book icon, or Ctrl/Cmd+E): each fence should be a register table.
- **Live Preview** (the default editing view): each fence should also show as a table, except the one your cursor is in, which shows the source.
- **Source mode**: fences should stay as plain text.

In a table:

- Each transaction has its date, flag, payee and narration cell spanning its posting rows.
- Amounts are right-aligned, negatives are red.
- The Balance column is present but empty. That is intended for now.
- Anything the plugin can't show appears under "Not shown in the register", with the line and the reason.

## Notes

- [[Daily/2026-11-30]]: normal transactions, with a flag, a single-string narration, and a comment.
- [[Daily/2026-12-01]]: one broken entry between good ones. The good ones should still show.
- [[Edge cases]]: fences in lists, tilde fences, a fence inside another fence, and an empty fence.
