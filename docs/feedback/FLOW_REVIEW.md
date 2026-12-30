# Flow review: read a change in the order it runs

Noted 2026-12-29. Not built.

## The request

> If I fixed a bug or added a new feature, with a new feature I don't know which file to review first. A good practice is going flow wise. For example, with an auth feature for 3 roles or more, we can go flow wise, and there could be a button that helps us go through the file review, flow by flow. The next level could be having the UI aside the code review, which will make it easier and more powerful.
>
> To develop this we can research how devs like to review PRs and code generated with AI. There are several open source repos we can use, because we also have to focus on token optimization.

## What the research says

Only the abstracts of the papers were readable, so method details are unchecked.

- In a [survey of 1,355 developers](https://arxiv.org/abs/2609.04207), only 10.2% called alphabetical order optimal, 63.9% worried it may make them miss bugs, and 66% asked for dependency-aware grouping and custom ordering.
- A [study of 23,241 pull requests](https://arxiv.org/abs/2506.10654) found reviewers left the alphabetical order in 44.6% of them: largest diff first, closest to the PR description first, or tests first. No single order suits everyone, so the order must be switchable.
- [GitHub's advice for agent-written PRs](https://github.blog/ai-and-ml/generative-ai/agent-pull-requests-are-everywhere-heres-how-to-review-them/) goes by risk: CI and test configuration first, then duplicated utilities, then one critical path traced end to end, with a test that fails without the change.
- A [study of AI-written PRs](https://arxiv.org/abs/2605.02273) reports that most get no review.

## The feature

A **Review** tab for a worktree, comparing the branch with its base.

```
 Flows                 Step 2 of 6  ·  Admin signs in        [ Prev ] [ Next ]
 > Admin signs in      api/app/controllers/sessions_controller.rb   +42 -3
   Member signs in     "Checks the password, then loads the role."
   Guest is refused    ------------------------------------------------------
   Other changes (3)   diff
 reviewed 4 / 11       [ Mark reviewed ]  [ Ask Claude about this ]
```

- Flows on the left, one step per file or function, in the order the code runs.
- Unchanged files that a flow passes through appear as dimmed context steps.
- **Every changed file is in the list.** What fits no flow goes to "Other changes", so nothing is hidden. The app checks this against git, not against what Claude said.
- Risk first: CI, test configuration, migrations, permissions and dependencies are flagged at the top.
- Reviewed marks survive a restart and reset for a file that changes again.
- A comment on a step can be put in the session's input box, never sent automatically.
- Other orders: by flow, tests first, largest first, by folder.

## Token use

| Level | What it does | Claude usage |
|---|---|---|
| 0 | Changed files, changed functions, who calls or imports them, ordered by rules | None |
| 1 | A "Group into flows" button: Claude gets the file list, function names, links between them, commit messages and the first prompt, not the diffs | One small call |
| 2 | "Explain this step" for one file | Only when clicked |

Level 1 results are cached until the diff changes. Token cost has to be measured on a real branch. For comparison, [one tool that sends the patch](https://github.com/ahmadrosid/nakama/pull/3247) reports 15,000 to 20,000 tokens per commit on a large PR.

A cheaper alternative to test: ask the session that wrote the code to write the flow map when it finishes. It already has the context. It may also leave out what it did not think about, which is why the check against git stays.

## The two configured projects need different methods

- **The web app** (TypeScript, TSX): imports give a usable dependency graph.
- **The API** (Ruby on Rails): files are loaded by naming convention, so an import graph finds little. Order by convention instead: routes, controller, policy, service, model, serializer, spec.
- **A feature across both** (auth usually is): the existing Groups feature already ties worktrees of different repos together, so a flow could run from the screen to the database.

## Open source to build on

| Project | Licence | Use |
|---|---|---|
| [tree-sitter](https://github.com/tree-sitter/tree-sitter) | MIT | Changed functions and references, for TypeScript and Ruby |
| [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) | MIT | Import graph, JavaScript and TypeScript only |
| [semdiff](https://github.com/garthdw/semdiff) | Apache-2.0 or MIT | Changed functions, their users, dependency ordering. Very small project (2 stars); Ruby support not checked |
| [t3code](https://github.com/pingdotgg/t3code/pull/26760) | MIT | An ordering by imports and file tiers to learn from |
| [aider](https://github.com/Aider-AI/aider) | Apache-2.0 | The "repo map" idea for a compact outline to send Claude |
| [ast-grep](https://github.com/ast-grep/ast-grep) | MIT | Pattern rules, for example finding permission checks |
| [difftastic](https://github.com/Wilfred/difftastic) | MIT | Optional syntax-aware diff display |

## Stages

- **F1, ordered review, no tokens.** Review tab, ordering rules for both project types, risk flags, reviewed marks, next and previous.
- **F2, flows.** The grouping button, flow list, context steps, per-step explanation.
- **F3, comments back to the session**, and review across a group's repos.
- **F4, UI beside the code.** The worktree's running dev server shown next to the diff. Later: click something on the screen to jump to its code.

F1 and F2 replace item N4 in [NEXT_BATCH.md](NEXT_BATCH.md).

## Rules this would change

- A second non-interactive `claude` run besides `/context` (level 1), only on a click.
- F4 shows web content inside the app, which is blocked today. It would need an isolated view limited to the local ports of that worktree, and its own security review.

## Open questions

- How do you review today: from the screen inwards, from the route or database outwards, or tests first?
- Is a flow one per role, as in the auth example, or one per user action?
- Review uncommitted work, the whole branch, or both (recommended: both, branch by default)?
- F4: is the app's own preview needed, or is a browser window beside Fanout enough for a start?

## To check first

Run F1's ordering by hand on a real finished branch from each project and see whether the order is the one you would have picked.
