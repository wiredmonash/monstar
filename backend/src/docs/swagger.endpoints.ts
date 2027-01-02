import express from 'express';

// Feeds swagger-autogen only (see #203): routers are imported by relative path,
// not the '@domains' barrels, which autogen can't resolve. Keep the mounts below
// in sync with server.ts.
import reviewsV2Router from '../domains/academics/reviews/reviews.v2.routes';
import unitsV2Router from '../domains/academics/units/units.v2.routes';
import freeTimeRouter from '../domains/freeTime/freeTime.routes';
import inviteRouter from '../domains/freeTime/invite.routes';
import gradesRouter from '../domains/grades/grades.routes';
import notificationsRouter from '../domains/identity/notifications/notifications.routes';
import usersRouter from '../domains/identity/users/users.routes';
import plannerCatalogueRouter from '../domains/planning/plannerCatalogue.routes';
import adminV1Router from '../domains/platform/admin/admin.v1.routes';

const app = express();

app.get(
  '/api/v1/csrf-token',
  // #swagger.tags = ['CSRF']
  // #swagger.summary = 'Get a CSRF token for subsequent state-changing requests'
  (_req, res) => res.json({ csrfToken: '' })
);

app.get(
  '/api/v2/reviews/better-handbook',
  // #swagger.tags = ['Reviews']
  // #swagger.summary = 'Get the reviews of Monash units from The Better Handbook'
  (_req, res) => res.json([])
);

app.use('/api/v2/units', unitsV2Router);
app.use('/api/v2/reviews', reviewsV2Router);
app.use('/api/v2/users', usersRouter);
app.use('/api/v2/users', gradesRouter);
app.use('/api/v2/users', freeTimeRouter);
app.use('/api/v2/groups', inviteRouter);
app.use('/api/v2/notifications', notificationsRouter);
app.use('/api/v2/planning', plannerCatalogueRouter);
app.use('/api/admin', adminV1Router);

export default app;
