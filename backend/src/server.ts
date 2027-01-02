/* --------- Load env + register @ aliases (must run before any import) ------ */
import './bootstrap';

/* ----------------------------- Module imports ----------------------------- */
import { fileURLToPath } from 'url';

import cookieParser from 'cookie-parser';
import cors from 'cors';
import csrf from 'csurf';
import express, { type RequestHandler } from 'express';

import { setupSwagger } from '@docs/swagger';
import errorMiddleware from '@shared/middleware/error.middleware';
import { dbConnect } from '@infrastructure/database/mongodb';
import { unitsV2Router } from '@domains/academics/units';
import {
  getElectivesPage,
  getUnitPage,
} from '@domains/academics/units/unitPage.controller';
import { reviewsV2Router } from '@domains/academics/reviews';
import { getBetterHandbookReviews } from '@domains/academics/reviews/betterHandbook.controller';
import { freeTimeRouter, inviteRouter } from '@domains/freeTime';
import { gradesRouter } from '@domains/grades';
import { usersRouter } from '@domains/identity/users';
import { notificationsRouter } from '@domains/identity/notifications';
import { plannerCatalogueRouter } from '@domains/planning';
import { adminV1Router } from '@domains/platform/admin';

/* --------------------------- Initialize Express --------------------------- */
const __filename = fileURLToPath(import.meta.url);

const app = express();
app.set('query parser', 'simple');

/* ------------------------ Environment configuration ----------------------- */
const isDevelopment = process.env.DEVELOPMENT === 'true';
const isProductionMachine = process.env.PRODUCTION_MACHINE !== 'false';
console.log(`Running in ${isDevelopment ? 'DEVELOPMENT' : 'PRODUCTION'} mode`);
console.log(
  `Production machine: ${isProductionMachine ? 'YES' : 'NO'} (secure cookies: ${!isDevelopment && isProductionMachine ? 'enabled' : 'disabled'})`
);

/* ------------------------------- Middlewares ------------------------------ */
if (isDevelopment) {
  app.use(
    cors({
      origin: 'http://localhost:4200',
      credentials: true,
    })
  );
}

app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ limit: '100kb', extended: true }));
app.use(cookieParser());

app.get('/unit/:unitcode', getUnitPage);
app.get('/electives', getElectivesPage);
app.get('/api/v2/reviews/better-handbook', getBetterHandbookReviews);

/* ---------------------------------- CSRF ---------------------------------- */
const csrfProtection = csrf({
  cookie: {
    httpOnly: true,
    secure: !isDevelopment && isProductionMachine,
    sameSite: 'strict',
  },
}) as unknown as RequestHandler;

// Reads skip it. On a first visit it sets a new secret on every response, so
// parallel reads would replace the secret that a token was just made from.
app.use((req, res, next) =>
  ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
    ? next()
    : csrfProtection(req, res, next)
);

/* --------------------------- CSRF Token endpoint -------------------------- */
app.get('/api/v1/csrf-token', csrfProtection, (req, res) => {
  // #swagger.tags = ['CSRF']
  // #swagger.summary = 'Get CSRF token'
  res.json({ csrfToken: req.csrfToken() });
});

/* --------------------- Database connection middleware --------------------- */
app.use(async (req, res, next) => {
  try {
    await dbConnect();
    next();
  } catch (err) {
    console.error('Database connection failed:', err);
    res.status(500).json({ error: 'Database connection failed' });
  }
});

/* --------------------------------- Routes --------------------------------- */
app.use('/api/v2/units', unitsV2Router);
app.use('/api/v2/reviews', reviewsV2Router);
app.use('/api/v2/users', usersRouter);
app.use('/api/v2/users', gradesRouter);
app.use('/api/v2/users', freeTimeRouter);
app.use('/api/v2/groups', inviteRouter);
app.use('/api/v2/notifications', notificationsRouter);
app.use('/api/v2/planning', plannerCatalogueRouter);
if (isDevelopment && !isProductionMachine) {
  app.use('/api/admin', adminV1Router);
}

/* ---------------------------- Swagger ui setup ---------------------------- */
setupSwagger(app).catch(console.error);

/* ------------------------ Error handling middleware ----------------------- */
app.use(errorMiddleware);

/* ---------------------------- Export for vercel --------------------------- */
export default app;

/* ----------------------- Start server for local dev ----------------------- */
if (process.argv[1] === __filename) {
  const PORT = Number(process.env.PORT) || 8080;

  dbConnect()
    .then(() => {
      app.listen(PORT, (err?: Error) => {
        if (err) console.error(err);
        console.log(`Server running on port ${PORT}`);
      });
    })
    .catch((err: unknown) => {
      console.error('Failed to connect to DB locally', err);
    });
}
