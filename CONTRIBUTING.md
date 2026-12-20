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

Merging a PR into `main` runs CI checks but does **not** automatically publish a release for every typo or refactor PR. To cut a versioned release:

1. **Recommended (GitHub Actions UI):** Go to **Actions → Release Windows (MSI & NSIS) → Run workflow**, choose `patch`, `minor`, `major`, or `from-commits`.
   - Bumps all 12 workspace/manifest files via `scripts/bump-version.mjs`
   - Syncs `package-lock.json` and `Cargo.lock`
   - Commits `chore(release): vX.Y.Z [skip ci]` and tags `vX.Y.Z`
   - Builds `.msi` and `-setup.exe` (NSIS), generates `SHA256SUMS.txt`, and publishes a GitHub Release with auto-generated notes.
2. **Manual tag:** Bump locally with `node scripts/bump-version.mjs patch|minor|major`, sync lockfiles (`npm install --package-lock-only && cargo update -w`), merge via PR, then push tag `vX.Y.Z`.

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
- For the `Release Windows` workflow to commit the version bump to protected `main`, add the `github-actions[bot]` / release workflow bypass (or use tag-push releases from a local bump PR if you want zero bots bypassing `main`!).
