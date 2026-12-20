## Summary
<!-- What changed and why? -->

## Type of Change (Conventional Commits)
- [ ] `feat:` — new feature (minor bump)
- [ ] `fix:` — bug fix (patch bump)
- [ ] `feat!:` / `BREAKING CHANGE:` — breaking change (major bump)
- [ ] `docs:` / `chore:` / `refactor:` / `test:` / `ci:` — no version bump

## Checklist
- [ ] Branch created from up-to-date `main` (no direct pushes to `main`)
- [ ] `npm run lint:no-hardcoded-theme` passes
- [ ] `npm run typecheck` and `npm test` pass
- [ ] `cargo check --workspace` / relevant `cargo test` pass
- [ ] Tested on Windows (and/or noted what was skipped)
