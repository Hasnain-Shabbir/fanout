---
name: code-review
description: Checklist for reviewing a change or pull request against this repo's rules. Use when reviewing a diff, a branch or a PR, or when self-reviewing before opening one.
---

# Code review

Review the diff (`git diff <base>...HEAD`) on two separate axes and report them separately, so one cannot hide the other.

## 1. Spec: does it do what was asked?
Missing or partial requirements, scope creep (behaviour nobody asked for), and requirements that look done but are wrong. Quote the line of the issue or description for each finding.

## 2. Standards: does it follow the repo?
Go through these, citing the rule:
- **Security** (`electron-security` skill): new IPC goes through `handle()`; paths via `knownWorktree()`; no shell strings; children via `limited()`; no new network call; nothing logged from terminals, prompts or sessions; preload function and `ARCHITECTURE.md` row added.
- **Errors** (`error-handling`): real error text reaches the UI; readers never throw; no stuck loading state.
- **Performance** (`performance`): no new unbounded timer, buffer or listener; no polling under 5 s.
- **Structure** (`architecture`, `file-size`): right layer and folder, no file over 400 lines, nothing duplicated that already exists in `shared/` or `lib/`.
- **Tests** (`testing`): logic has a unit test including a bad-input case; flows have e2e; the PR lists the commands actually run with real results.
- **Style** (`code-quality`): useful names, comments only for non-obvious reasons, no dead code, no `any`, colours from variables, icons from lucide.
- **Settings:** a new setting touches type, default, validator plus test, dialog, and says live vs new terminals.
- **Commits and PR:** `type(scope): message`, one logical change each, DCO sign-off, PR text follows the template.

## 3. Report
Group findings as **Must fix** (rule break, bug, security), **Should fix**, **Nit**. Skip anything a tool already enforces. Say what you did not verify. Do not approve a change you could not run.
