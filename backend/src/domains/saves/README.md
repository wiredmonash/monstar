# Saves

The code behind a record that the browser encrypts and only its owner can read. Each student has one record per kind: their [marks](../grades/README.md) and their [timetable](../freeTime/README.md).

To add a kind, make its model with `saveModel()` and its two routes with `SaveController`. The model checks that `data` looks encrypted and isn't too long. That's all the backend can check, because it has no key.

`version` goes up with each save. A browser sends the version it knows, and gets a 409 with the newer save if another device was faster. The frontend's [auto-save](../../../../frontend/src/app/features/auto-save/) then merges the two.

The API lets only the student read or change their record; admins can't either. A deleted account keeps its records for 7 days, when nobody can read or change them. Then the [user model](../identity/users/user.model.ts) deletes every kind with the account.
