# Contributing to WinFinder

WinFinder uses a branch → Pull Request → CI workflow. Direct pushes to `main` are blocked.

## 1. Branching and Commits

Create a short-lived branch from an up-to-date `main`:

```bash
git checkout main
git pull origin main
git checkout -b feat/short-description   # or fix/, docs/, chore/, refactor/
```

Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages and PR titles:

| Prefix | Example | When to use |
| :--- | :--- | :--- |
| `feat:` | `feat: add remote bookmark sync` | New user-facing feature |
| `fix:` | `fix: clear search on folder navigation` | Bug fix |
| `feat!:` / `BREAKING CHANGE:` | `feat!: redesign plugin manifest v2` | Breaking change |
| `docs:` | `docs: update FTP guide` | Documentation only |
| `refactor:` / `test:` / `chore:` / `ci:` | `refactor: simplify tree sort` | Internal cleanup, tests, tooling |

Do not bump package versions or push `v*` tags in contributor PRs — maintainers handle releases after PRs merge.

## 2. Checks Before Opening a PR

Run these locally so CI passes on the first try:

```bash
# Rust
cargo check --workspace
cargo test -p winfinder-core --lib
cargo test -p winfinder-ftp-client -p winfinder-ssh-client

# Frontend & theme guard
npm run lint:no-hardcoded-theme
npm run typecheck
npm test
npm run build
```

## 3. Opening a Pull Request

1. Push your branch to your fork (or `origin` if you are a collaborator):
   ```bash
   git push -u origin feat/short-description
   ```
2. Open a Pull Request into `main` and fill in the PR template checklist.
3. Wait for all 4 required CI checks to pass:
   - `Rust (ubuntu-latest)`
   - `Rust (windows-latest)`
   - `Frontend & E2E (ubuntu-latest)`
   - `Frontend & E2E (windows-latest)`
4. Once approved and green, the PR is squash-merged into `main` and the branch is deleted.

## 4. Reporting Bugs and Feature Ideas

Include your Windows version, WinFinder version, steps to reproduce, and any relevant logs (mask passwords, tokens, and hostnames before pasting).
