# Contributing to WinFinder

WinFinder follows a standard open-source branch → Pull Request → CI → Release workflow.

## 1. Branching & Pull Requests

Direct pushes to `main` are blocked. Always work on a short-lived branch created from `main`:

```bash
git checkout main
git pull origin main
git checkout -b feat/short-description   # or fix/, chore/, docs/, refactor/
```

Commit using **Conventional Commits**:
- `feat: add remote bookmark sync` → **minor** bump (`0.1.6` → `0.2.0`)
- `fix: clear search on folder navigation` → **patch** bump (`0.1.6` → `0.1.7`)
- `feat!: redesign plugin manifest v2` (or `BREAKING CHANGE:` in body) → **major** bump (`0.1.6` → `1.0.0`)
- `docs:`, `chore:`, `ci:`, `refactor:`, `test:` → no release bump

Open a Pull Request into `main`, wait for CI (`Rust (ubuntu-latest)`, `Rust (windows-latest)`, `Frontend & E2E (ubuntu-latest)`, `Frontend & E2E (windows-latest)`) to pass, then **Squash and merge** and delete the branch.

## 2. Releases (MSI & NSIS)

Merging normal PRs into `main` runs CI checks without creating a release. To cut a versioned release while keeping `main` locked:

1. **GitHub Actions UI (recommended):** Go to **Actions → Release Windows (MSI & NSIS) → Run workflow** and choose `patch`, `minor`, `major`, or `from-commits`.
   - Bumps all workspace/manifest version files via `scripts/bump-version.mjs` and syncs `package-lock.json` and `Cargo.lock`.
   - Pushes `release/vX.Y.Z` and opens a PR into `main` automatically via `secrets.RELEASE_TOKEN` (or prints a 1-click PR link in the workflow summary if `RELEASE_TOKEN` is unavailable/pending approval).
   - Once CI passes, merge the release PR into `main`.
   - The `detect-release` job notices the new `package.json` version, pauses at the `release` environment for approval, builds `.msi` and `-setup.exe` (NSIS) + `SHA256SUMS.txt`, and publishes the GitHub Release (creating tag `vX.Y.Z`).
2. **Manual tag:** Bump locally with `node scripts/bump-version.mjs patch|minor|major`, sync lockfiles (`npm install --package-lock-only && cargo update -w`), merge via PR, or push tag `vX.Y.Z`.

## 3. Repository Settings Checklist (Maintainers)

Enable these rules on **GitHub** (`Settings → Rules → Rulesets` or `Branches`) and mirror them on **Forgejo** (`Settings → Branches`):
- Protect `main`:
  - Require a pull request before merging (at least 1 approval if collaborating; 0 if solo maintainer).
  - Dismiss stale approvals when new commits are pushed.
  - Require status checks to pass before merging:
    - `Rust (ubuntu-latest)`
    - `Rust (windows-latest)`
    - `Frontend & E2E (ubuntu-latest)`
    - `Frontend & E2E (windows-latest)`
  - Require branches to be up to date before merging.
  - Block force pushes and branch deletion.
  - Allow **Squash merging** as the default and enable **Automatically delete head branches**.
- Add a **Tag ruleset** matching `v*` to block force updates and deletions (and restrict creation to admins if using `RELEASE_TOKEN`).
- Add a **`release` Environment** (`Settings → Environments`) with **Required reviewers** set to the owner/maintainers who approve publishing releases.
