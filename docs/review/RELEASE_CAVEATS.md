# Release caveats

What to know before releasing the 2026-12 work. None of it has been merged,
pushed or released.

## Merging is releasing

GitHub Pages serves the root of `main`, so **a merge to `main` is live for users
within minutes**. The GitHub release with its download is a separate, later step.

The branches are stacked: each contains the ones above it.

| | Branch | Contains |
|---|---|---|
| 1 | `fix/data-safety` | Import gate, rescue of damaged saves, tab sync |
| 2 | `fix/save-and-access` | Full storage, backups, keyboard use, dialogs, phone cards |
| 3 | `fix/import-identity` | Same-named items are no longer swapped on import |
| 4 | `fix/accessibility` | Names, contrast, touch targets, status messages, unfinished units, file upload on every import |
| 5 | `fix/accessibility-followup` | Corrections to 4 from a last independent review |
| 6 | `fix/release-readiness` | Release workflow, tests in CI, corrected docs. No change to the app |
| 7 | `fix/browser-compat` | Numbers typed in Firefox are no longer lost; "Skip to content" works in Chrome (broken by 4) |
| 8 | `fix/trait-cost-decimal` | A custom trait's cost with a comma is refused instead of saved as another number; editing a trait's text no longer changes a unit's points |
| 9 | `fix/unreadable-limits` | A limit the browser can't read no longer removes the saved one |
| 10 | `fix/final-review` | Picking a trait no longer changes the costs a unit came with; a tool that compares your own lists with the published version |
| 11 | `fix/stale-builder` | Update Unit no longer saves an old version over what undo, a restored backup or another tab put there; corrections to 10 |
| 12 | `fix/draft-costs` | Corrections to 11 from an independent review; undo gives an unsaved unit its own trait costs back |
| 13 | `fix/trait-undo` | Corrections to 12 from the next review: undo restores exactly what a trait edit changed on each unit |
| 14 | `fix/regroup-units` | Free units can join a battle group that already has some of them |
| 15 | `fix/undo-from-library` | Corrections to 13: the open form takes a saved unit from the library instead of working it out |
| 16 | `feat/move-between-groups` | A Move button takes a unit to another battle group with its quantity and transport |
| 17 | `fix/import-ids` | A file in which two records share an id is refused, or its records are told apart if it is a full backup |
| 18 | `fix/undo-weapons` | Corrections to 15: undo no longer gives a weapon the trait cost of one that was removed |
| 19 | `fix/undo-own-costs` | Undo gives an unsaved unit its own trait costs back in two more cases: a copy whose saving was undone, and another tab's version in between |

**Never merge 1 without 2.** On its own, 1 can take a healthy older save for a
damaged one when the browser's storage is full: the app opens empty and moves the
save to the rescue copy.

**Never merge 4 without 5.** On its own, 4 can delete an army by accident: press
Delete, change your mind, type a points target and press Enter twice. (Undo brings
it back.)

**Never merge any of 10 to 17 without 18.** On its own, the picker fix in 10 can save a trait
cost that was just undone, and its comparison tool can call lists the same that it didn't
compare. On its own, 11 replaces the open unit even when restoring a backup failed, and 12 can
give an unsaved unit the wrong trait cost after several undos. 13 and 14 can still save
an undone trait cost, if two units were saved from one form. 15, 16 and 17 can save the trait cost of
a removed weapon on another one, after an undo.

The exact steps are in [REVIEW_SEQUENCE.md](REVIEW_SEQUENCE.md).

## Put in the release notes

- **Imported lists may show other points than before.** An import now uses the
  sender's units, not yours of the same name. Lists you already have don't change.
- **Lists that an older version already altered can't be repaired.** The original
  units were never stored. Import the file again.
- **"(imported)" names.** Something that shares a name with yours but differs is
  added as "Guards (imported)". The app lists every such decision.
- **Friends on the older version** get extra copies when they import a file that
  contains "(imported)" items.
- **A faction its author renamed** is added again each time its look changes
  afterwards. The app says so each time.
- **Two open tabs** now follow each other. When one saves, the other's undo
  history is cleared.
- **A damaged save** can be downloaded, but the app can't repair it.
- **Firefox lost numbers** typed with a comma, letter or space: an army's target
  was erased, a unit went back to its default size, a custom trait's cost became 0.
  Values already lost can't be recovered.

## Left for the owner to decide

These came out of the first-use review. They are design choices, so nothing was
changed.

- **Back button.** Back leaves the app from anywhere, even with a dialog open.
  Unfinished work now triggers the browser's own warning, but phones may skip it.
- **Changing the class** still clears stats, traits and weapons (it can now be
  taken back). Should weapons and still-valid traits carry over instead?
- **Importing the same army twice** makes two armies with one name. The app now
  says so first. Should the second one be renamed?
- **Copying a backup** to the clipboard counts as backing up, as the guide says.
  Download is now the main button.
- **First steps.** Nothing in the app explains unit, task force, army, or links
  to the guide.
- **After a reload** the app opens an empty Unit Builder, not the list you were on.
- **Empty battle groups print a page each**, with only a heading and "No units". A new
  army has three groups, so this is common. The overview page lists them anyway, and
  empty army groups are already skipped. Should these be too?
- **`1.500` means 1.5**, in every browser and in the version on `main`. As a
  points target it becomes 1, and the old target is replaced. The app can't know
  whether 1500 was meant, so nothing was changed.

## How formatted numbers are read

**Decide this before merging branch 7.** Its number fix (`759966c`) stops Firefox from
losing values, but it also changes what some input means in Chrome.

Measured in Chrome 153 and Firefox 159 set to English, typed and pasted, as the
target of an army that had 2000. `main` and branch 6 behave the same.

| Entered | Chrome before | Firefox before | Both with branch 7 |
|---|---|---|---|
| `1,500`, `1 500`, `1'500` | 1500 | target erased | 1500 |
| `2,5` | 25 | target erased | 25 |
| `1.500`, `2.5` | 1, 2 | 1, 2 | 1, 2 |
| `1.500,00` | 1 | target erased | 1 |
| `1.500.000` | 1 | target erased | Chrome 1; Firefox keeps 2000 |
| `-500` | target erased | target erased | **500** |
| `10-20` | target erased | target erased | **1020** |
| `1e3` | 1 | 1 | **13** |

- **Chrome set to German** reads a comma as a decimal sign. There `2,5` was 2 and is
  now **25**, and `1,500` was 1 and is now **1500**. So the fix assumes that a comma
  never marks a fraction in a whole-number field.
- **Text composed by an input method** can't be stopped by the page, and the fix then
  adds it again: composing `1,500` in Chrome saved **115150150015001500**. This was
  simulated with developer tools. No real keyboard is known to do it, and phones
  weren't tested. Ordinary typing and pasting are not affected.
- **Dialogs.** Up to branch 8, a limit the browser can't read (`1.500.000` in Firefox, a
  lone `.` in Chrome) in Edit Army, Edit Task Force, Edit Force or a trait's stack cap
  removes the saved limit without a message. Branch 9 refuses it, says so at the field
  and keeps the saved one. An empty field still means no limit. So do `0` and `.5`, and
  `1.5` becomes 1, as before.
- **Unit size and stats** drop the same characters. What still can't be read gives the
  default, as before.
- **A custom trait's cost** may be negative or a half. On branch 7, `0,5` is still 5 in
  English Chrome and 0.5 in German Chrome. Branch 8 refuses it in every browser:
  "Enter a number with a dot, like 0.5." The saved cost stays, and so do the points of saved units.
  German Chrome loses a spelling that worked, and the field loses its up and down
  arrows. Costs already saved as 5 by mistake can't be told apart from real ones.
- **A unit from a file with its own cost for a trait** keeps that cost, and its points,
  when you edit only the trait's name or description (branch 8). Until then, any edit
  gave it your cost without a word. The trait picker did the same when any other trait
  was ticked, until branch 10. Changing the trait's cost still reaches every unit;
  typing the same cost again counts as no change.

What the filter leaves is visible while you type. The exception is `1.500`: the
field still shows it while 1 is used.

## Known and left as they are

Found by the last review, which called the app safe to ship. Neither loses data,
so the reviewed version wasn't changed for them.

- Right after typing a points target, a click with Ctrl held is ignored. The typed
  value is kept.
- Right after typing a new group name, pressing Remove on an entry saves both, but
  keyboard focus goes to the page instead of the next entry.

Found later, and small:

- **Move** takes a whole entry to another battle group. For part of a stack, use the
  stepper and Add Unit; in a free-pick army the part added that way has no transport.
- Reset asks to confirm right after saving, when nothing would be lost.
- An imported army can hold units in battle groups beyond its number of groups. They count
  in the points, but aren't shown or printed.
- If another tab changes the open unit while you type in it, what was typed until then
  is offered back; the next keys go into the new version.
- A trait's cost changed in another tab doesn't reach an unsaved unit here that has its
  own cost for that trait. In the same tab it does.
- **Repeated ids.** v1.0.0 could, very rarely, give two records one id, so your own backup
  is never refused for that. Both records are kept, lists go on using the one they used
  before, and the preview says so. Any other file is refused if two of its items share an id,
  and nothing is imported. The exception is two slots of one task force: the
  battle groups then use the second, as in the published version.
- Right after a trait's price was changed during a conflict between two tabs, "Use this
  version" and one undo show an unsaved unit at the other tab's list price instead of its own
  cost. The next undo puts that right; saving the unit before that stores the list price.
- A clone made after a trait edit gets the list price, not the original's own cost, when both
  the cloning and that edit are undone. Which of the two is right hasn't been decided.
- `compare_backup.js` treats ids as the app does: always text. The app never makes other
  ids. In a hand-made file with numbers as ids, the app drops the links from armies to
  task forces and from forces to armies. The tool reports that as changed points.

## Before a GitHub release

- **The request still says v1.0.0**, which exists, so the workflow would stop
  without doing anything. A release needs a new tag.
- **The notes are the first release's** ("First release of the ..."). They need new
  text, which is the owner's to write. The points above belong in it.
- **A release now starts only from `main`**, or by hand. v1.0.0 was made by pushing
  a feature branch; doing that again would have published the old app under the new
  version. The change is a commit of its own, so it can be reverted alone.
- **Pages doesn't wait for the tests.** It publishes `main` even if they fail. Only
  a required check in the repository settings would prevent that; it is the
  owner's choice and nothing was changed there.
- A release runs the data and import tests on its file, not the browser tests.
- Tested in Chrome 153 and 159. In Firefox 151 and 159: building with the keyboard,
  backup, restore, import, undo, two tabs, full storage and a damaged save, all on
  branch 6. Not tested: Safari, real phones, a Mac, real screen readers, a printer.
  Printing was checked as PDF in Chrome 153, letter and A4, on branch 12: task forces,
  armies and forces of up to 30 units, transports, and very long cards. No unit was
  missing, cut off or split between pages.
  With a screen reader, check whether "Confirm: ..." and import results are read twice:
  the app announces them, and some readers also read the changed or focused text.
- **One test in `ui.test.js` fails in Playwright's Firefox**: "every page can be
  reached and opened with Tab and Enter". On the last page it presses Tab past the end
  and expects to come round to the top, as Chrome does. Playwright's Firefox never
  gets there: 151 stays on the last control, 159 goes back to the last text field.
  Both also do this on a page with only a link, a text field and a button, so it isn't
  the app. Started from the top each time, all seven pages are reached. Not checked in
  a normal Firefox window. CI runs these tests only in Chrome.
- `tools/render_master.js` isn't part of CI: its output changes with every
  intended change to a card, so it stays a tool for comparing before and after.

Fixed on branch 6: the release workflow fetched a file renamed in June (#9), docs
and `build_assets.py` named old files (#10), and nothing ran in CI (#11).

Points and rules that are still undecided: see
[OPEN_RULES_QUESTIONS.md](OPEN_RULES_QUESTIONS.md).
