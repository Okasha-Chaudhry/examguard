# ExamGuard backend (NestJS + PostgreSQL)

## Run

```
npm install
npm run dev      # development, restarts on every change
npm run seed     # once: demo users (password Password123), course, exam and assignment
npm run build && npm start   # production
```

Copy `.env.example` to `.env` and fill in `DATABASE_URL` and `JWT_SECRET`. Tables are created on start (`db/schema.sql`).

## Structure

```
src/
  main.ts                 starts the app: /api prefix, CORS, JSON limit, error filter, database
  app.module.ts           joins all modules; AuthGuard runs before every route
  database/               DatabaseService: pg pool, query(), queryOne(), camelCase rows
  common/                 shared by all modules (CoreModule is @Global)
    auth.guard.ts           login check (401) + @Roles check (403); @Public() skips it
    decorators.ts           @Public(), @Roles(), @CurrentUser()
    token.service.ts        JWT create / verify, logout through token_version
    access.service.ts       "is this my course / exam?", attendance, presence, audit log
    policy.service.ts       security policy (weights, risk levels, banned apps / sites)
    events.gateway.ts       Socket.IO: live monitor, block / resume events
    grading.service.ts      auto-grading and submitting
    paper.service.ts        random paper per student
    all-exceptions.filter.ts  every error -> { message }, PostgreSQL error codes -> 400 / 409
  auth/  admin/  courses/  questions/  exams/  attempts/  proctor/
  reports/  assignments/  plagiarism/  client/
                          one module per feature: controller (routes) + service (logic)
  seed.ts                 demo data
```

Each feature module has:
- `*.controller.ts`: the routes (`@Get`, `@Post` ...) and who may call them (`@Roles`)
- `*.service.ts`: the logic and the SQL
- `*.module.ts`: tells Nest which controller and services belong together

The auto-submit job is a `@Cron` in `attempts/auto-submit.service.ts`.
