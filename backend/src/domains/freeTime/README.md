# Free time

Friends see when they are all free, without seeing each other's classes. [ADR 0025](../../../../.docs/adr/0025-share-busy-times-encrypted.md) says why it works this way.
Routes: `/api/v2/users/:userId/timetable`, `/calendar` and `/groups` for the student themselves, `/api/v2/groups/:groupId` for an invite

- **Timetable** ([timetable.model.ts](timetable.model.ts)): one [save](../saves/README.md) per student, with their link from Allocate+, their classes, and the keys of their groups.
- **Group** ([group.model.ts](group.model.ts)): the title and each member's busy times, encrypted with the group's key. That key is made in the browser and is only in the invite link, behind the `#`, which browsers don't send. So the backend can't read a group either.
- **Calendar** ([calendar.gateway.ts](calendar.gateway.ts)): loads the calendar behind a student's own link, because browsers can't load it from another site. It loads from Allocate+ only, and it stores and logs nothing.

What the database can show is which accounts share a group, and when each of them last updated their times.

The API tells members nothing about each other's accounts, because a review shows its author's account id. A member only learns which entry is their own.

MongoDB deletes a group that none of its members opened for 180 days. The last member to leave deletes it too, and the [user repository](../identity/users/user.repository.ts) takes a deleted account out of its groups at once.
