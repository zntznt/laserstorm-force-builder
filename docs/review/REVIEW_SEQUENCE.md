# Review sequence

For the five stacked branches prepared in December 2026. Everything up to step 4
is local and changes nothing. **Step 5 publishes to users.**

## 1. Check that nothing has moved

```bash
cd ~/repos/laserstorm-force-builder
git fetch origin
git log -1 --format=%h origin/main
for b in data-safety save-and-access import-identity accessibility; do git log -1 --format="%h $b" fix/$b; done
```

Expected: `8d7d3d7`, then `2b72d42`, `c2639cc`, `74053a1`, `a41f5db`. If `main` has
moved, stop: the stack has to be brought up to date and tested again first.

## 2. Read the changes, in this order

Read 1 and 2 as one change. Each line shows only what that branch adds.

```bash
git diff origin/main..fix/data-safety
git diff fix/data-safety..fix/save-and-access
git diff fix/save-and-access..fix/import-identity
git diff fix/import-identity..fix/accessibility
git diff fix/accessibility..fix/release-readiness
```

| Branch | Look hardest at |
|---|---|
| 1 | `_cleanBundle`, `_mergeBundle`, `_atomicImport` |
| 2 | `_store`, `_diskIsNewer`, `useThisVersion`, `undoState`, `openModal`/`closeModal` |
| 3 | `_contentKey` and the rule written above it, `_mergeBundle` |
| 4 | `_keepUnit`/`bringBackUnit`, `_afterPress`, `confirmBtn` |
| 5 | `.github/workflows/` and `tools/release.test.js` |

## 3. Run the tests on the top of the stack

```bash
cd ~/repos/laserstorm-force-builder-worktrees/release-readiness
node --test tools/data_safety.test.js tools/import_identity.test.js tools/release.test.js
PLAYWRIGHT=<path> CHROMIUM=<path> node --test --test-concurrency=1 tools/ui.test.js tools/a11y.test.js tools/first_use.test.js
```

## 4. Try it with a copy of real data

1. On the live site: Data, Full Backup, Download.
2. Open `index.html` from the worktree above, and import that file on the Data page.
3. Compare the points of a few armies with the live site. They must be the same.
4. Print one army. Import an army a friend sent, and read the report it shows.
5. Repeat on a phone if you can.

Then go through "Left for the owner to decide" in
[RELEASE_CAVEATS.md](RELEASE_CAVEATS.md) and the open
[rules and points questions](OPEN_RULES_QUESTIONS.md). None of them blocks a merge.

## 5. Publish: one merge

Merge the **top** branch once. It contains the other four, so users never see a
state in between.

1. Push `fix/release-readiness` and open one pull request from it into `main`.
   Pushing it starts no release and no deployment.
2. Wait for both jobs of the Tests workflow. It runs for the first time there.
3. Merge with a merge commit, so that it can be undone in one step. Pages then
   deploys.
4. Open the live site, reload, and check that your own lists are there.

In smaller steps, `main` may stop after branch 2, 3, 4 or 5. **Never after 1.**

## 6. If something is wrong

```bash
git revert -m 1 <merge commit>
```

Then push. The previous version reads what the new one saved, with the same
points: this was tested in both directions. What it can't do is recognise
"(imported)" items as the same again, so importing a file twice may add copies.

## 7. A GitHub release, later and separately

Not needed for the live site. See "Before a GitHub release" in
[RELEASE_CAVEATS.md](RELEASE_CAVEATS.md).
