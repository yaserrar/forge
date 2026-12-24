---
name: compare-output
description: Show exactly which generated files change between a git ref and the working tree, over every matrix combination, in seconds and without installing anything. Use after editing shared templates, layouts or src/ to prove that other stacks did not change, and to choose which matrix rows to run.
argument-hint: "[git ref, default HEAD] [row filter]"
---

# Compare generated output

From the root of the repo:

```bash
npx tsx .claude/skills/compare-output/compare.ts                # working tree against HEAD
npx tsx .claude/skills/compare-output/compare.ts v0.3.0         # against a release
npx tsx .claude/skills/compare-output/compare.ts HEAD fastapi   # only rows whose id contains "fastapi"
```

It renders every matrix row with both versions of forge and groups identical changes: `12x README.md` means the same
line changed in 12 projects. Random secrets and migration dates are masked. Rows the old version can't render (a new
option) are listed as new. It writes only to a temporary folder, which it removes.

## Reading it

- Every line should be one you meant to change. One you did not expect is a bug in a shared template: fix it.
- No difference for a stack means its matrix rows don't need to run again for this change.
- A changed line in code, package.json, requirements or go.mod: run the matrix rows named next to it.
- It proves what changed, not that the result works.
