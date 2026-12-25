# Review sequence

For the twenty-one stacked branches prepared in December 2026. Everything up to step 4
is local and changes nothing. **Step 5 publishes to users.**

## 1. Check that nothing has moved

```bash
cd ~/repos/laserstorm-force-builder
git fetch origin
git log -1 --format=%h origin/main
for b in data-safety save-and-access import-identity accessibility accessibility-followup release-readiness browser-compat trait-cost-decimal unreadable-limits final-review stale-builder draft-costs trait-undo regroup-units undo-from-library import-ids undo-weapons undo-own-costs conflict-and-clone-costs; do git log -1 --format="%h $b" fix/$b; done
git log -1 --format=%h feat/move-between-groups
```

Expected: `8d7d3d7`, then `2b72d42`, `c2639cc`, `74053a1`, `a41f5db`, `53aa705`,
`fda99af`, `c6838ec`, `c8aa84b`, `f2fdf7c`,
`20f84ba`, `4a11c9a`,
`02d347a`, `337d3eb`, `3c2b470`,
`8ba3a90`, `60fec72` (branch 17), `7339ec7` (branch 18), `b81b3e5` (branch 19), `33f38be` (branch 20), `30a95fb` (branch 16). Branch 21 is on top of those. If `main` has moved, stop: the stack has to be brought up to date and tested again first.

## 2. Read the changes, in this order

Read 1 and 2 as one change, and 4 and 5 as one change. Each line shows only what that branch adds.

```bash
git diff origin/main..fix/data-safety
git diff fix/data-safety..fix/save-and-access
git diff fix/save-and-access..fix/import-identity
git diff fix/import-identity..fix/accessibility
git diff fix/accessibility..fix/accessibility-followup
git diff fix/accessibility-followup..fix/release-readiness
git log -p --reverse fix/release-readiness..fix/browser-compat
```

| Branch | Look hardest at |
|---|---|
| 1 | `_cleanBundle`, `_mergeBundle`, `_atomicImport` |
| 2 | `_store`, `_diskIsNewer`, `useThisVersion`, `undoState`, `openModal`/`closeModal` |
| 3 | `_contentKey` and the rule written above it, `_mergeBundle` |
| 4 | `_keepUnit`/`bringBackUnit`, `_afterPress`, `confirmBtn` |
| 5 | `_afterPress` |
| 6 | `.github/workflows/` and `tools/release.test.js` |
| 7 | The `beforeinput` listener, `setArmyPtsLimit`, `saveCustomTrait` |

Branch 7 is two separate fixes and this documentation:

- `759966c` numbers typed in Firefox. Branch 20 limits it to browsers other than Chrome: see
  "How formatted numbers are read" in [RELEASE_CAVEATS.md](RELEASE_CAVEATS.md).
- `3fc4a48` "Skip to content" in Chrome.

They don't depend on each other. To publish without the first, run
`git revert 759966c` on branch 7. That also removes `tools/firefox_fields.js`, so skip
the Firefox step below, and take the number fix out of the caveats. To publish
without both, use `fix/release-readiness` in steps 3 and 5.

**Branch 8, `fix/trait-cost-decimal`,** is on top of branch 7: a custom trait's
cost takes a dot, never a comma, and changes only when you change it. Read it with
`git log -p --reverse fix/browser-compat..fix/trait-cost-decimal`. It needs branch 7's number fix, so don't revert `759966c` under it. The optional
`prototype/strict-whole-numbers` changes the same lines: using both means resolving
small conflicts in `index.html` and `tools/firefox_fields.js`.

**Branch 9, `fix/unreadable-limits`,** is one commit on top of branch 8. The prototype
replaces the fields it repairs, so with the prototype it isn't needed.

**Branch 10, `fix/final-review`,** is on top of branch 9: a unit's own trait costs
survive the trait picker, and `tools/compare_backup.js` for step 4.

**Branch 11, `fix/stale-builder`,** is on top of branch 10: the unit open in the builder
follows an undo, a restored backup and another tab.

**Branch 12, `fix/draft-costs`,** corrects 10 and 11.

**Branch 13, `fix/trait-undo`,** corrects 12.

**Branch 14, `fix/regroup-units`,** is one commit about battle groups: `_assignRest`.

**Branch 15, `fix/undo-from-library`,** corrects 13. Look
hardest at `_syncBuilder`. After any change there, also run
`node tools/builder_random.js`: random work in the builder, checked after every step.

**Branch 16, `feat/move-between-groups`,** is the one new feature: `moveEntry` and
`_sameEntry`.

**Branch 17, `fix/import-ids`,** is about files in which two records share an id: `_idTwins`,
and `separate` in `_migrateState`.

**Branch 18, `fix/undo-weapons`,** corrects 15, so publish 10 to 18 together. Look hardest at
`_weaponAt`: which weapon of the saved unit one in the form is.

**Branch 19, `fix/undo-own-costs`,** is one commit: `_libraryWas`, and `other` in an undo step.

**Branch 20, `fix/conflict-and-clone-costs`,** finishes 7 and 19: `_storedStep`, the loop in
`renew`, `cloneUnit`, and the first line of the `beforeinput` listener.

**Branch 21, `fix/undo-conflict-review`,** corrects 20: `priced`, and where `renew` leaves a way back.

**To stop earlier:** only after branch 6 (worktree `release-readiness`). 7 to 21 belong together.

## 3. Run the tests on the top of the stack

```bash
cd ~/repos/laserstorm-force-builder-worktrees/undo-conflict-review
node --test tools/data_safety.test.js tools/import_identity.test.js tools/release.test.js
npm install --no-save --no-package-lock playwright@1.63.0 && npx playwright install chromium
node --test --test-concurrency=1 tools/ui.test.js tools/a11y.test.js tools/first_use.test.js
APP_URL="file://$PWD/index.html" node tools/golden_master.js /tmp/points.json && diff tools/points_baseline.json /tmp/points.json
```

Use that Playwright version: it is the one CI uses. Another one brings another
Chrome, and the two have already behaved differently once.

**Firefox, by hand.** CI installs only Chrome, so it doesn't run this file:

```bash
npx playwright install firefox
node --test tools/firefox_fields.js
```

Expected: 21 pass. That was measured with Firefox 151 and 159; this command installs
155. To use a Playwright and a Firefox you already have, put
`PLAYWRIGHT=<folder of the playwright package> FIREFOX=<path to its firefox>` in
front of the second command. It has to be Playwright's own Firefox.

## 4. Try it with a copy of real data

1. On the live site: Data, Full Backup, Download.
2. Open `index.html` from the worktree above, and import that file on the Data page.
3. Compare the points of everything in that file with the published version:
   `node tools/compare_backup.js <the file>`. It needs no browser and changes nothing.
   It must say "All points are the same."; otherwise it names each unit, task force,
   army and force that differs. "Not compared" means it couldn't check. It checks points, not how things look, so open an army too.
4. Print one army. Import an army a friend sent, and read the report it shows.
5. Repeat on a phone if you can.

Then go through "Left for the owner to decide" in
[RELEASE_CAVEATS.md](RELEASE_CAVEATS.md) and the open
[rules and points questions](OPEN_RULES_QUESTIONS.md).

## 5. Publish: two waves

First branches 1 to 6, which also bring the tests to GitHub, then everything else.

1. Push `fix/release-readiness` and open a pull request from it into `main`.
   Pushing it starts no release and no deployment.
2. Wait for both jobs of the Tests workflow. It runs for the first time there.
3. Merge with a merge commit, so that it can be undone in one step. Pages then deploys.
4. Open the live site, reload, and check that your own lists are there.
5. The same with `fix/undo-conflict-review`.

In smaller steps, `main` may stop after 2, 3, 5 or 6, but **never after 1, 4, or 7 to 20.**

## 6. If something is wrong

```bash
git revert -m 1 <merge commit>
```

Then push. The previous version reads what the new one saved, with the same
points: this was tested in both directions, the last time on branch 12. What it can't do is recognise
"(imported)" items as the same again, so importing a file twice may add copies.

## 7. A GitHub release, later and separately

Not needed for the live site. See "Before a GitHub release" in
[RELEASE_CAVEATS.md](RELEASE_CAVEATS.md).
