---
title: List only perks that last
status: accepted
date: 2027-01-02
tags: [frontend, product]
---

# List only perks that last

## Context

Sites such as UNiDAYS and Student Edge list hundreds of student deals and change them every week. Nobody at MonSTAR can keep up with that, and a discount that has ended is worse than one we never showed.

## Decision

The student perks page shows about twenty perks that stay the same for years, such as the GitHub Student Developer Pack and half-price public transport. Like the [jobs page](0022-noticeboard-in-the-repo.md), it is one file in the repo, [perks.ts](../../frontend/src/app/features/perks/perks.ts), and nobody has to look after it.

A perk in the list:

- Is a lasting program. A sale, a code or a free trial isn't one.
- Names no price, code or end date, because those change.
- Says who gets it when not every student does.
- Links to the page of whoever gives it, without a referral code.

To bring the list up to date anyway:

1. Open the link of each perk.
2. Correct its text, or remove it if it has ended.
3. Set `LAST_CHECKED` to today. Students see this date on the page.

A new perk also needs a picture of its packet in `frontend/public/art/perks/`, named after its `id`.

We rejected these:

- **Weekly deals:** the page links to UNiDAYS and Student Edge for those.
- **A script that checks every link:** most of the pages block scripts, and a page can stay up after its discount has ended.
- **Affiliate links:** students couldn't tell whether we list something because it's good or because it pays us.

## Consequences

- A perk that changes or ends stays wrong until someone tells us or checks the list.
- A new perk needs a pull request, or an email to us.
