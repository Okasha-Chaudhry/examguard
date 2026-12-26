# ExamGuard frontend

React web app for students, teachers and admins (Vite, Tailwind CSS, React Router, Axios, Chart.js, Socket.io client).

```
npm install
copy .env.example .env      # VITE_SERVER_URL = backend URL without /api
npm run dev                 # http://localhost:5173 (the desktop app opens this address)
npm run build               # production files in dist/
```

| Folder | What is in it |
|---|---|
| `src/lib/` | `api.js` (Axios + token + downloads), `socket.js`, `auth.jsx` (login state), `format.js`, `examguard-client.js` (desktop app / extension bridge) |
| `src/components/` | Sidebar layout and shared UI (buttons, cards, modal, toasts, confirm dialog) |
| `src/pages/student/` | Dashboard, courses, exams, **ExamPage** (the proctored exam screen), results, assignments |
| `src/pages/teacher/` | Dashboard, courses, roster, announcements, question banks, exam builder, live monitor, attendance, results, integrity report, assignments |
| `src/pages/admin/` | Dashboard, users, departments, courses, exams, security policy, audit logs |
