# Planning

- The course plans a student makes in the course planner, one record per student.
  Routes: `/api/v2/users/:userId/planning`
- Every [unit](../academics/units/), cut down to what the course planner reads. Public, and the same for everyone.
  Routes: `/api/v2/planning/units`

Only the student can read or change their plans; admins can't either. The model checks all of it. The [user model](../identity/users/user.model.ts) deletes them with the account.

[grades](../grades/) stores its records the same way: a fix to the access or version check belongs in both.
