---
title: Link a unit with the older one it took over from
status: accepted
date: 2027-01-02
tags: [frontend, backend, infra, product]
---

# Link a unit with the older one it took over from

## Context

Monash sometimes replaces a unit with one that has another code. In 2027 FIT3234 took over from FIT2004. The reviews stay with the old code, so a student who looks at FIT3234 doesn't find them.

The handbook has no field that says which unit follows which. [0026](0026-work-out-new-units-from-the-handbook.md) turned such links down, because a prohibition only says that a student can't take both units. The prohibition alone was the problem. MGF5003 "Writing effective literature reviews for management research" excludes a unit that left the handbook, BEX6003 "Contemporary issues in management research", but it isn't the same unit under another code.

## Decision

A unit took over from an older one when all of these are true:

1. Its code is new in this handbook, and it is taught this year.
2. It excludes the older unit or has the same name.
3. No older unit that it excludes or shares its name with is still in the handbook.
4. There is a second sign that the two belong together:
   - they have the same name, and the new unit excludes the older one or keeps the letters or the number of its code, or
   - another unit's prerequisites accept either of the two.

When in doubt there is no link. In 2027 this gives eight units.

We checked the rule against the notes that Monash writes on some pages, such as "This unit was previously coded CDS1302." Of the 65 units that took over in the handbooks of 2025 to 2027, 23 have such a note. For 22 of them the rule finds exactly the units in the note. For MDC4502 it finds one more.

"Sync unit data" works the links out and stores `tookOver` on the new unit and `replacedBy` on the older one. Links from earlier years stay, unless the older unit is back in the handbook. "Refresh unit data" lists the links it finds in its pull request.

The older unit keeps its card, its page and its reviews.

We rejected these:

- **Only Monash's notes:** none of the eight units of 2027 has one.
- **Moving the reviews to the new unit:** they are about the older unit, and the content may have changed along with the code.

## Consequences

- A unit that took over doesn't count as new. Without the second sign it gets no mark at all.
- Each sync works out the links of this handbook again. A wrong one from an earlier year stays until somebody removes it from the database.
- "Sync unit data" also runs when the sync itself changes on `main`, so a change to the rule reaches the database without anyone starting it.
- At New Year the unit loses the clapperboard on its card and its place on the page with all new units. The clapperboard on its own page stays until the first review.
