# Planning

The course plans a student makes in the course planner, one record per student.
Routes: `/api/v2/users/:userId/planning`

Only the student can read or change them; admins can't either. The model checks all of it. A deleted account keeps them for 7 days, when nobody can read or change them. Then the [user model](../identity/users/user.model.ts) deletes them with the account.

[grades](../grades/) stores its records the same way: a fix to the access or version check belongs in both.
