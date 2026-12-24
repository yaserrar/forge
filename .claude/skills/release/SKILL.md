---
name: release
description: Prepare a new version of @yaserrar/forge for npm. Checks, version number, commit, tag, and the publish command for the user to run.
argument-hint: "[patch | minor | major | x.y.z]"
disable-model-invocation: true
---

# Release forge

Requested version: $ARGUMENTS (empty: propose one in step 2).

1. **State.** On `main`, clean tree, level with `origin/main` after `git fetch`. If not, stop and say what is in the way.
2. **Version.** Read `git log --oneline $(git describe --tags --abbrev=0)..HEAD`. While forge is below 1.0: a new option
   or stack is a minor, only fixes is a patch. Compare with `npm view @yaserrar/forge version`. If the user gave no
   version, propose one with the list of changes and wait for the answer.
3. **Checks.** `npx tsc --noEmit`, `npx vitest --run`, `npm run build`, `npm audit --omit=dev`.
4. **Projects.** Run the `compare-output` skill against the last tag. Run the matrix for the stacks that changed, and
   always the `fastapi` rows: pip resolves indirect packages on the day of the install, and that broke new projects on
   2026-12-06. Any failure stops the release.
5. **Package.** `npm pack --dry-run`: `dist/cli.mjs` and the templates are in it, nothing private is. The README is true:
   choices, ports, requirements, number of combinations (`npx tsx scripts/matrix.ts --list | wc -l`).
6. **Commit and tag.** `npm version <x.y.z>`: it commits `x.y.z` and tags `vx.y.z`, like the releases before it.
7. **Hand over.** Do not push or publish. Publishing can't be undone and needs the user's npm login. Give them:

   ```bash
   git push origin main --follow-tags
   npm publish
   npx @yaserrar/forge@latest --version
   ```

   `npm version` makes an annotated tag, so `--follow-tags` pushes it.

End with the changes in a few plain sentences the user can paste into the GitHub release.
