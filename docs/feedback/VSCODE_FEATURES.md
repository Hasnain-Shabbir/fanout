# What to bring over from VS Code

Asked on 2026-12-30: study VS Code and list the features Fanout needs, such as adding and editing files.

Based on the feature folders and file actions in [microsoft/vscode](https://github.com/microsoft/vscode) (`src/vs/workbench/contrib`, `src/vs/editor/contrib`) and on Fanout's Files and Changes views.

## What Fanout has
Explorer tree with file icons and change marks, editor tabs, syntax colours, save with a conflict check, find and replace in a file, folding, bracket matching, go to file (⌘P, `name:line`), read-only diffs (uncommitted or against the base branch), terminals, splits.

## Missing, in the order to build

| # | Feature | What it covers | Size |
|---|---|---|---|
| E1 | File operations | New file, new folder, rename, move by dragging, duplicate, delete, copy path, reveal in Finder, right-click menu in the tree | Medium |
| E2 | Search across files | ⇧⌘F, match case / whole word / regex, include and exclude, results with line previews, replace all with preview | Medium |
| E3 | Editing comfort | Multiple cursors, auto-closing brackets and quotes, word wrap, toggle comment, go to line, auto save, more languages (Ruby is missing) | Small |
| E4 | Working with changes | Discard a file or a block, stage, commit, change marks in the editor gutter, edit inside the diff | Medium |
| E5 | Find your way | Breadcrumbs, symbols in file (⇧⌘O), recently opened files, command palette | Medium |
| E6 | Code intelligence | Go to definition, find references, hover types, errors and warnings, autocomplete (needs a language server per language) | Large |
| E7 | Later | Format on save, file history, image preview, three-way merge | Mixed |

Not planned: an extension marketplace, a debugger, notebooks, settings sync, remote development. **Open in VS Code** stays for those.

## Rules these change
- E1: the Files view "never creates/renames/deletes". It would, inside a worktree only, with the same path containment as reading and saving. Delete goes to the macOS Trash, never a permanent delete.
- E4: the Changes view is "strictly read-only". Discarding loses work, so it names the files and asks first.
- E6: starts another program per language and uses much more memory.

## To decide
- E4: should Fanout stage and commit, or stay review-only and leave that to Claude? (recommended: discard and stage first, commit later)
- E6: is it needed at all while VS Code is one click away? (recommended: decide after E1 to E5)
