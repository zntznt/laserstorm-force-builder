# Open rules and points questions

Nothing on this page has been changed. Each item needs either a source in the
LaserStorm (2nd Edition) rulebook or a decision by the owner. Every value below
was measured on the current version on 2026-12-24. Line numbers are for
`index.html`.

## Points: these look like mistakes, but fixing them changes saved totals

| # | What happens | Measured | Where |
|---|---|---|---|
| P1 | A unit that may only be a Hero can join a task force as a Unit for nothing | Offered as Unit, Independent and Hero; as a Unit it costs 0 (as a Hero, 5) | `availableTypesFor`, `slotPointValue` |
| P2 | Adding a plain unit merges into a mechanized entry of the same unit and charges for its transports | 138 becomes 276; the unit alone is 60, so 198 was expected | `libQuickAddUnit`, `confirmAddUnit` (`addFPUnit` already avoids it) |
| P3 | Some +10% prices are 5 points too high, from decimal rounding | 50→60, 100→115, 200→225, 350→390 | `roundToFive` |
| P4 | The order of Burst and Rapid Fire on a weapon changes the price | 32 or 35 per stand for the same traits | cost engine, `impTCost` |

P1 to P3 contradict the app's own behaviour elsewhere, so they need a decision
about timing and a release note, not a rulebook. P4 needs the rulebook: which of
the two prices is right?

## Rules: the app disagrees with its own text

| # | Question | What the app says | What the app does |
|---|---|---|---|
| R1 | Is there a minimum of 1 point per shot? | Cost Reference: "1 pt per shot" | A stand with 10 shots at 10" costs 11; adding Repeating Fire lowers it to 6 |
| R2 | Does Selective need two or more weapons for its discount? | "×0.8 (needs 2+)" | A single Selective weapon gets it: 24 instead of 29 per stand |
| R3 | Can Cavalry ride in transports? | Transport trait: "Infantry or Cavalry"; Cavalry class panel: "No" | Only Infantry and Field Guns are offered |
| R4 | Are Scouts troops? | Class panel: "Troops" | Troop-only traits exclude them |
| R5 | Is speed below the class base worth a discount? | Reference mentions only "over base" | Each inch below takes off 0.25, which only shows once it adds up to a whole point: Cavalry (base 8") costs 5 at 8" and 4 at 4" |
| R6 | Do walker and grav surcharges apply to every ground vehicle? | "all ground vehicles" | Scouts and AFVs pay; Super Heavies and Behemoths don't |
| R7 | Can aircraft carry troops? | Aircraft can buy Transport | They pay for it (10 becomes 28 per stand at six stacks) but are never offered as a transport |
| R8 | Do traits that need a Hero also allow a Hero Commander? | "[Hero]" | Only Hero is allowed |

## Legality and totals: how strict should the app be?

- **L1** A task force that breaks its own limits isn't flagged in the army that
  uses it.
- **L2** Senior and Lord commanders can be kept after the army no longer has
  enough task forces, and one task force can be in two armies.
- **L3** An expeditionary force totals task-force armies by everything in their
  pool, but free-pick armies by what is deployed.
- **L4** Support and mechanized units show their base price on screen and the
  adjusted price in print. The totals agree.
