---
title: Share busy times with friends, encrypted for the group
status: accepted
date: 2027-01-02
tags: [frontend, backend, product, security]
---

# Share busy times with friends, encrypted for the group

## Context

To find a time to meet, friends have to compare their timetables one by one. A timetable says where someone is and when. The people who can read our database are the students' classmates ([0021](0021-encrypt-marks-in-the-browser.md)), so we don't want to hold timetables that we can read.

Allocate+, Monash's timetable site, gives each student a link to their own calendar. We can't collect class times from it ourselves, because its `robots.txt` forbids that to everyone.

## Decision

A student makes a group and sends their friends one link. Everyone in the group sees when the others are busy and when all of them are free, but never which class or where. There is no search for other students.

**The timetable.** A student pastes their own calendar link, or picks the hours when they are busy. Their browser saves both in their account, encrypted with their student key, like the marks. It loads the calendar again on every visit, so changes in Allocate+ reach the group.

**The group.** Each group has its own key. The browser makes it and puts it in the invite link behind the `#`, which browsers don't send to a server. With that key it encrypts the group's name and each member's name and busy times. The backend stores only the encrypted text, which accounts are in the group, and when each of them last updated their times.

**The calendar.** Our backend loads it for the browser, because a browser can't read it from another site. It loads from `my-timetable.monash.edu` only, and it neither stores nor logs the link or the calendar.

A group has up to ten people. MongoDB deletes it when none of them has opened it for 180 days.

We rejected these:

- **Busy times that our server can read:** it could then find the free times itself, but the team could see where their classmates are.
- **One key per member instead of one per group:** we could shut somebody out of a group, but someone new would see each friend's times only after that friend's next visit.
- **Friend requests:** students would have to find each other on MonSTAR first. They already have a group chat.
- **Our own list of class times, to pick from:** we would have to collect it from Allocate+.

## Consequences

- Somebody who has both the invite link and our database can open that group without joining it. The team could also change our code so that it keeps a calendar while it passes through.
- Everyone with the link can join until the group is full, and nobody can remove somebody else. The group shows who is in it. To shut someone out, the others make a new group.
- A friend's times are as old as that friend's last visit, so the group shows when each timetable was last checked.
- If Allocate+ changes its calendar or refuses our server, students can still pick their busy hours by hand.
- The backend can't check what is in a timetable or a group. Each browser has to skip what it can't read.
