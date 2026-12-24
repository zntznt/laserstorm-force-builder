# Release caveats

What to know before releasing the 2026-12 work. None of it has been merged,
pushed or released.

## Order

The branches are stacked. Review and merge them in this order:

| | Branch | Contains |
|---|---|---|
| 1 | `fix/data-safety` | Import gate, rescue of damaged saves, tab sync |
| 2 | `fix/save-and-access` | Full storage, backups, keyboard use, dialogs, phone cards |
| 3 | `fix/import-identity` | Same-named items are no longer swapped on import |
| 4 | `fix/accessibility` | Names, contrast, touch targets, status messages, unfinished units, file upload on every import |

**Never release 1 without 2.** On its own, 1 can take a healthy older save for a
damaged one when the browser's storage is full: the app opens empty and moves the
save to the rescue copy.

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

## Before releasing

- The release workflow still fetches `laserstorm-force-builder.html`, which no
  longer exists (issue #9). A release would fail until that is fixed.
- README and CLAUDE.md still mention `army-builder.html` in places (issue #10).
- The tests don't run in CI yet (issue #11).
- Not tested: Safari, Firefox, real phones, real screen readers, a printer. With
  a screen reader, check whether "Confirm: ..." and import results are read twice:
  the app announces them, and some readers also read the changed or focused text.
- `tools/golden_master.js` passes the wrong argument to `slotPointValue`, so its
  `slotValues` are always 0 and would miss a change there.

Points and rules that are still undecided: see
[OPEN_RULES_QUESTIONS.md](OPEN_RULES_QUESTIONS.md).
