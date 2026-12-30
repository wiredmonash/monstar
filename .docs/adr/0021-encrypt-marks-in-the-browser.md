---
title: Encrypt marks in the student's browser
status: accepted
date: 2026-12-29
tags: [frontend, backend, security]
---

# Encrypt marks in the student's browser

## Context

The grade calculator saves a student's marks in their account, so they have them on every device. Club members with an Atlas or Vercel login, or a copy of the connection string, can read the production database. So can everyone who can push to `main`, by changing the live site.

Monash doesn't run MonSTAR, students do. The people who could read those marks are the students' classmates, so an API that refuses admins isn't enough. We also didn't want to ask students for an extra step.

## Decision

The browser encrypts the marks, and the backend stores only the encrypted text. The key comes from the [key service](../../key-service/README.md), a Cloudflare Worker outside our backend. It makes the student's key from a master key and their Google account number each time they sign in with Google, and only that browser can read the answer.

The key service runs in the club's Cloudflare account. The maintainer and the club's shared login are administrators there, so the club can manage it without the maintainer. GitHub deploys the service by itself when its files change on `main`, so the live service matches the public code.

We rejected these:

- **A password for the marks:** an extra step, and a student who forgets it loses their marks.
- **A key made from the Google account number alone:** our database holds that number too.
- **A key on our own server:** it would sit next to the marks, in reach of the same people.
- **A key in the student's Google Drive:** Google asks the student for an extra permission.

## Consequences

- The maintainer has both the master key and the database, so one person could still open marks, on purpose. Someone outside the team could take over the key service.
- Everyone who can push to `main` could change the key service so that it gives out the master key, and then open marks. That change would be public. GitHub could ask the maintainer to approve each deployment, but we chose to keep it automatic.
- Everyone with the club's shared login could do the same in Cloudflare, where the change wouldn't be public. That login also owns our hosting, which has the database's address. We could limit it to DNS, but then only the maintainer could manage the account.
- Without the master key, no new browser can open the saved marks. The maintainer keeps a copy.
- The backend can't check, count or convert marks any more. If the calculator saves a wrong value, nothing refuses it. When the format changes, the calculator has to convert old saves itself.
- When the key service is down, students can still sign in. In a browser without the key, the calculator says that it could not load the marks and tries again.
- Safari deletes the key after seven days without a visit. The student then signs in with Google again to open the calculator, and only for that.
- A change to our own frontend, its hosting or its DNS could send marks elsewhere before the browser encrypts them. Reviewers can only catch that in the code.
