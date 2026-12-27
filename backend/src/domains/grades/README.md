# Grades

The marks a student enters in the grade calculator, one record per student. Not the grades of a unit: those are in [academics](../academics/).
Routes: `/api/v2/users/:userId/grades`

Only the student can read or change them; admins can't either. The model checks all of it. The [user model](../identity/users/user.model.ts) deletes them with the account.

[planning](../planning/) stores its records the same way: a fix to the access or version check belongs in both.
