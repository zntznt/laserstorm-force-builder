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

**Never merge 1 without 2.** On its own, 1 can take a healthy older save for a
damaged one when the browser's storage is full: the app opens empty and moves the
save to the rescue copy.

**Never merge 4 without 5.** On its own, 4 can delete an army by accident: press
Delete, change your mind, type a points target and press Enter twice. (Undo brings
it back.)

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

## Known and left as they are

Found by the last review, which called the app safe to ship. Neither loses data,
so the reviewed version wasn't changed for them.

- Right after typing a points target, a click with Ctrl held is ignored. The typed
  value is kept.
- Right after typing a new group name, pressing Remove on an entry saves both, but
  keyboard focus goes to the page instead of the next entry.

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
- Tested in Chrome 153 and 159. In Firefox 159, only editing, deleting and the phone
  navigation were tried. Not tested: Safari, real phones, a Mac, real screen readers,
  a printer. With
  a screen reader, check whether "Confirm: ..." and import results are read twice:
  the app announces them, and some readers also read the changed or focused text.
- `tools/render_master.js` isn't part of CI: its output changes with every
  intended change to a card, so it stays a tool for comparing before and after.

Fixed on branch 6: the release workflow fetched a file renamed in June (#9), docs
and `build_assets.py` named old files (#10), and nothing ran in CI (#11).

Points and rules that are still undecided: see
[OPEN_RULES_QUESTIONS.md](OPEN_RULES_QUESTIONS.md).
