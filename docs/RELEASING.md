# Releasing

Releases are tag-driven. Pushing a tag `vX.Y.Z` runs [`release.yml`](../.github/workflows/release.yml), which builds the arm64 and x64 DMGs, writes `SHA256SUMS` and creates a **draft** GitHub Release. Nothing is published until you publish the draft.

Versioning follows [SemVer](https://semver.org/): patch for fixes, minor for features, major for breaking changes to saved data or workflow.

## Steps (maintainer)

1. Be on a clean `staging`, up to date, with CI green. `npm run typecheck && npm test`.
2. Move the `[Unreleased]` entries in `CHANGELOG.md` under a new `## [X.Y.Z]` heading.
3. Bump the version and commit it (the tag is made separately so the commit can be signed off):
   ```bash
   npm version X.Y.Z --no-git-tag-version
   git add package.json package-lock.json CHANGELOG.md
   git commit -s -m "chore(release): vX.Y.Z"
   ```
4. Open a `staging → main` pull request and merge it with a **merge commit** (not squash, so `staging` and `main` do not diverge) once CI passes.
5. Tag the merge commit on `main` and push the tag:
   ```bash
   git switch main && git pull
   git tag -s vX.Y.Z -m "vX.Y.Z"   # or -a if you do not sign tags
   git push origin vX.Y.Z
   ```
6. Wait for the **Release** workflow. It fails early if the tag does not match `package.json`.
7. Download both DMGs from the draft, open each on a Mac of that type, check `shasum -a 256 -c SHA256SUMS`, and edit the generated notes. Mark the Intel build experimental unless a person has run it on Intel hardware.
8. Publish the draft. Users with the opt-in update check on see it within a day.

## Notes

- Builds are unsigned and not notarized, so first launch needs "Open Anyway" (see the README).
- A bad release: delete the draft or mark the release as pre-release, fix forward, and tag the next patch. Never move or reuse a tag.
- `THIRD_PARTY_NOTICES.md` is generated: run `node scripts/gen-third-party.mjs` after dependency changes.

- Branch rules are applied with `scripts/apply-branch-rules.sh` once the repo is public (GitHub Free does not enforce them on private repos).
