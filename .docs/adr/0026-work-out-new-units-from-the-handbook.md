---
title: Work out which units are new from the handbook
status: accepted
date: 2027-01-02
tags: [frontend, backend, infra, product]
---

# Work out which units are new from the handbook

## Context

We want to show students which units run for the first time this year. The handbook doesn't say so. Each page only has a menu with the years that a unit's code was in the handbook.

A new code isn't always a new unit. In 2027 Monash gave new codes to older units, such as FIT2004, which became FIT3234. Of the 333 codes that are in the 2027 handbook for the first time, about half belong to an older unit or aren't taught this year.

## Decision

A unit is new when all of these are true:

1. This handbook year is the first one in its page's menu.
2. It is taught this year.
3. Its prohibitions name no older unit.
4. No older unit has the same name.

Two new codes may share a name, such as ATS3575 and APG5575. In 2027 this gives 161 new units. When in doubt, a unit gets no mark, because calling an old unit "brand new" is worse than missing a new one.

The scraper checks the first point and "Sync unit data" the other three, because only the database still knows the units that have left the handbook. Each sync works it out again for every unit and stores the handbook year in `newIn`, or `null`.

Nobody has to do anything for a new year. The next handbook brings its own new units and takes the mark off the old ones. If that refresh doesn't get merged, the marks disappear at New Year, because only units with `newIn` from this calendar year on count as new.

We rejected these:

- **Every code we haven't stored before:** we only have the handbooks since 2024, and recoded units would count.
- **Linking an old unit to the new one by its prohibitions:** a prohibition only says that a student can't take both, not that one follows the other. [0027](0027-link-units-that-took-over.md) asks for a second sign.
- **A list kept by hand:** somebody would have to come back to it every year.

## Consequences

- A unit with a new code, a new name and no prohibition against its older version still counts as new.
- A new unit loses its mark when a unit with the same name leaves the handbook during the year.
- The ribbon on a unit's card and page also goes away with its first review. The page with all new units and the posters on the home page keep the unit until the end of the year.
