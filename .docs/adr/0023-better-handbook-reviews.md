---
title: Show reviews from The Better Handbook as their own cards
status: accepted
date: 2027-01-01
tags: [frontend, backend, product]
---

# Show reviews from The Better Handbook as their own cards

## Context

The Better Handbook is another site where students review units. On 1 January 2027 it had 53 reviews of 31 Monash units, and nine of those units had no review on MonSTAR. Its owner lets us show them if the cards look different from ours and link to that site.

## Decision

Unit pages show these reviews in a section of their own, below ours. The cards have The Better Handbook's colours and logo, and each one links to the same review over there.

They don't count towards a unit's ratings, and students can't like them. They also stay out of the AI overview, the structured data and the text we send to search engines. [Google's rules](https://developers.google.com/search/docs/appearance/structured-data/review-snippet) for structured data say "Don't aggregate reviews or ratings from other websites."

The backend asks The Better Handbook's API for all of its Monash reviews, and Vercel's CDN keeps the answer for a day. We save nothing in our database. The browser picks out the reviews of its unit, and leaves out a review that is also on MonSTAR.

We rejected these:

- **A copy in our database:** somebody would have to keep it up to date, and a review that is deleted over there would stay here.
- **A request for each unit:** The Better Handbook would get one for every unit a student opens, instead of a few a day.
- **One list with our own reviews:** the two sites rate different things. They ask about teaching, content, difficulty and workload, and we ask about enjoyment, simplicity and usefulness.

## Consequences

- A change or a deletion over there takes up to two days to reach MonSTAR.
- When their API is down, or the backend has no key, the section is missing and the rest of the page still works. Previews have no key.
- Every unit page downloads all the reviews, about 15 KB for the first 53. If there are many hundreds one day, the page should ask for its own unit only.
