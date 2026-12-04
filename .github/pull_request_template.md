## Summary
<!-- What changed, in 2-3 lines. -->

## Why
<!-- The problem it solves. Link the issue: Closes #123 -->

## Verification
<!-- Commands you actually ran and their real results. -->
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run e2e` (if the change touches UI, pty, git or main)

## Not verified
<!-- What you did not test and why. -->

## Checklist
- [ ] PR is into `staging` and the title is `type(scope): message`
- [ ] Commits are signed off (`git commit -s`)
- [ ] No file over 400 lines; no new network call or timer
- [ ] New IPC channel or setting is documented and validated (see CONTRIBUTING.md)

## Rollback
<!-- How to undo it. Usually: revert this PR. -->
