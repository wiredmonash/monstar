---
title: Let students rate a unit with stars only
status: accepted
date: 2027-01-02
tags: [frontend, backend, product]
---

# Let students rate a unit with stars only

## Context

Most units have few reviews or none. A review asks seven questions, and of the 140 students who have written one, 88 stopped after the first. On Letterboxd people give a film stars with one tap and write about it only when they feel like it. We want the same for units, and keep the full review as it is.

## Decision

A student taps their stars on the unit's page or in the list on their own profile, half stars included, and MonSTAR saves them at once. We call that a quick rating. The list has the finished units from their grade calculator, and a search adds any other.

- **One rating:** a review rates enjoyment, simplicity and usefulness, and we work out the overall rating from those. A quick rating is only the overall one, because three rows of stars aren't quick.
- **It counts:** a unit's overall rating is the average of its reviews and quick ratings. The unit says "6 ratings, 2 reviews".
- **Once per student:** a review replaces the student's quick rating, and a student who has reviewed a unit can't add one.
- **Nobody sees who rated what:** other students see the average and the number of ratings. Most usernames are still the student's authcate, and someone who only taps stars doesn't expect their name next to them.
- **Stored apart from reviews:** each account holds its own stars, and each unit holds a list of stars without names. Every change builds that list again from the accounts, so the two can't drift apart.
- **The number of ratings matters when sorting:** otherwise a single tap could put a unit at the top of "Highest Overall". The sort adds three ratings of 3.6, the average on MonSTAR, to every unit. The unit itself still shows its plain average.
- **Google only gets the written reviews:** it [asks for ratings that come with a comment and a name](https://developers.google.com/search/docs/appearance/structured-data/review-snippet), so the structured data leaves quick ratings out.

Only student accounts can rate.

We rejected these:

- **A review without text:** every page that lists or counts reviews would have to leave it out again.
- **Opening the sign-in page as soon as a visitor taps:** someone who sets the stars with the keyboard would leave the page at the first half star. The box shows a link to sign in instead, and saves the stars afterwards.

## Consequences

- People who can read the production database can see which units a student rated. We can't encrypt the stars like the marks ([0021](0021-encrypt-marks-in-the-browser.md)), because the backend has to count them.
- Enjoyment, simplicity and usefulness stay empty on a unit that only has quick ratings.
- The ribbon on a new unit ([0026](0026-work-out-new-units-from-the-handbook.md)) and the clapperboard on the card of a unit that took over ([0027](0027-link-units-that-took-over.md)) go away with the first quick rating, as they do with the first review.
- Deleting a review leaves the unit unrated. The stars it replaced don't come back.
