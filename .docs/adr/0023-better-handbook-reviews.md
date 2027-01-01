---
title: Show reviews from The Better Handbook as their own cards
status: accepted
date: 2027-01-01
tags: [frontend, backend, product]
---

# Show reviews from The Better Handbook as their own cards

## Context

The Better Handbook is another site where students review units. On 1 January 2027 it had 53 reviews of 31 Monash units, and nine of those units had no review on MonSTAR. Ten of the reviews are on MonSTAR too, seven of them with changes. Its owner lets us show them if the cards look different from ours and link to that site.

## Decision

Unit pages show these reviews in a section of their own, below ours. The cards have The Better Handbook's colours and logo, and each one links to the same review over there.

They count like our own reviews: towards a unit's number of reviews and its overall rating, on its page, in the unit list and on the home page. Enjoyment, simplicity and usefulness come only from our own reviews, because The Better Handbook doesn't ask about them. Students can't like these reviews, and they stay out of the AI overview.

Search engines only get our own rating as structured data. [Google's rules](https://developers.google.com/search/docs/appearance/structured-data/review-snippet) for it say "Don't aggregate reviews or ratings from other websites."

The backend asks The Better Handbook's API for all of its Monash reviews, and Vercel's CDN keeps the answer for a day. The browser picks out the reviews of its unit. Each time the backend asks, it also saves the star ratings on the units, because the database sorts and filters the unit list. It also compares the texts, and leaves out a review that shares a passage of 50 letters with one of ours for that unit, so a review on both sites counts once.

We rejected these:

- **Cards that don't count:** a unit page would show a review next to the words "No reviews".
- **A copy of the reviews in our database:** we don't need the texts there, and their writers gave them to another site.
- **A request for each unit:** The Better Handbook would get one for every unit a student opens, instead of a few a day.
- **One list with our own reviews:** the two sites rate different things. They ask about teaching, content, difficulty and workload, and we ask about enjoyment, simplicity and usefulness.

## Consequences

- A change or a deletion over there takes up to two days to reach MonSTAR.
- When their API is down, the section is missing and the rest of the page still works. The saved ratings still count.
- If The Better Handbook closes, the cards disappear by themselves, but somebody has to remove the saved ratings.
- Without a key the backend shows and saves nothing. Previews have no key.
- A unit's rating on MonSTAR can differ from the one Google shows.
- Every unit page downloads all the reviews, about 9 KB for the first 43. If there are many hundreds one day, the page should ask for its own unit only.
