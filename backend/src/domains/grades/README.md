# Grades

The marks a student enters in the grade calculator, one record per student. Not the grades of a unit: those are in [academics](../academics/).
Routes: `/api/v2/users/:userId/grades`

The browser encrypts the marks with a key from the [key service](../../../../key-service/README.md), so the backend can't read them. The model only checks that they look encrypted and aren't too long.

[`GradeRecord`](../../../../frontend/src/app/features/grades/engine/grade-record.types.ts) in the frontend describes what is inside `data`. For example, the browser has this:

```ts
{
  version: 1,
  units: [{ code: 'FIT2004', mark: 80, tasks: [], ... }],
  targetWam: 75,
  laterUnits: 8,
  malaysia: false,
}
```

And the database has this:

```ts
{ _id: ObjectId('...'), version: 3, data: 'sP9ybLXOcO0WZKMF.QbNuqRG9ye_huxeF3pmVJ4d...' }
```

The outer `version` goes up with each save. The one inside is the format of the record.

The API lets only the student read or change their record; admins can't either. The [user model](../identity/users/user.model.ts) deletes it with the account.
