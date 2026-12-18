---
name: development_workflow
description: Git conventions and development workflow for this project
type: feedback
---

**Git Commit Conventions:**

Always create NEW commits (don't amend unless explicitly requested). Never skip hooks (--no-verify) unless user explicitly requests it.

**Why:** If a pre-commit hook fails, the commit did NOT happen. Using `--amend` would modify the PREVIOUS commit, potentially destroying work.

**How to apply:** After hook failure, fix the issue, re-stage files, and create a NEW commit.

**Branch Strategy:**
- Main branch: `main`
- Target `main` for pull requests. Pushes to `main` trigger the [release workflow](../releases.md).

**Development Commands:**

```bash
# Testing
npm test                    # Run the full suite
npm run test:watch          # Watch mode
npm run test:coverage       # Text summary and coverage/coverage-final.json

# Building
npm run format:json         # Compact and format compendium JSON
npm run build:packs         # Format, validate, and compile to LevelDB
npm run build:copy          # Deploy to local Foundry (reads env/.env)
npm run build:all           # build:packs + build:copy
```

**Local Deployment:**
See the [build and deploy guide](../developer/build-deploy.md) for current configuration. Copy `env/local.env.example` to `env/local.env`, set `LOCAL_DIR` to the existing Deathwatch system directory, and use `npm run build:copy:local`.

Example `env/local.env`:
```
LOCAL_DIR=path/to/FoundryVTT/Data/systems/deathwatch
```
