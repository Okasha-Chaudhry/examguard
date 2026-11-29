// End-to-end tests of the user stories against a real (temporary) MongoDB
process.env.JWT_SECRET = 'test-secret';
process.env.CLOUDINARY_CLOUD_NAME = '';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { io: connect } = require('socket.io-client');
const connectDB = require('../src/config/db');
const app = require('../src/app');
const initSockets = require('../src/sockets');
const m = require('../src/models');
const { sweepExpiredAttempts } = require('../src/services/cron');
const { UPLOAD_DIR } = require('../src/services/storage');

let db, server, io, base, socket;
const t = {};
const ids = {};

before(async () => {
  db = await MongoMemoryServer.create();
  await connectDB(db.getUri('examguard_test'));
  server = http.createServer(app);
  io = initSockets(server);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  for (const s of await m.Snapshot.find().select('+localFile')) {
    if (s.localFile) fs.rmSync(path.join(UPLOAD_DIR, s.localFile), { force: true });
  }
  socket?.close();
  await io.close();
  await mongoose.disconnect();
  await db.stop();
});

async function call(method, url, { token, body, expect = 200 } = {}) {
  const res = await fetch(`${base}/api${url}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
  assert.strictEqual(res.status, expect, `${method} ${url} -> ${res.status} ${JSON.stringify(data).slice(0, 300)}`);
  return data;
}

const nextEvent = (name) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`no ${name} event`)), 3000);
  socket.once(name, (p) => { clearTimeout(timer); resolve(p); });
});

test('US-01 authentication and roles', async () => {
  await m.User.create({ name: 'Admin', email: 'a@x.com', role: 'admin', passwordHash: await m.User.hashPassword('Password123') });
  t.admin = (await call('POST', '/auth/login', { body: { email: 'a@x.com', password: 'Password123' } })).token;
  await call('POST', '/auth/login', { body: { email: 'a@x.com', password: 'wrong' }, expect: 401 });
  await call('POST', '/auth/login', { body: { email: { $ne: null }, password: 'x' }, expect: 400 });
  for (const [key, email] of [['teacher', 't@x.com'], ['teacher2', 't2@x.com']]) {
    await call('POST', '/admin/users', { token: t.admin, expect: 201, body: { name: key, email, password: 'Password123', role: 'teacher' } });
    t[key] = (await call('POST', '/auth/login', { body: { email, password: 'Password123' } })).token;
  }
  for (const key of ['s1', 's2']) {
    const r = await call('POST', '/auth/register', {
      expect: 201, body: { name: key, email: `${key}@x.com`, password: 'Password123', rollNo: key, role: 'admin' },
    });
    assert.strictEqual(r.user.role, 'student');
    assert.strictEqual(r.user.passwordHash, undefined);
    t[key] = r.token;
  }
  await call('GET', '/admin/users', { token: t.s1, expect: 403 });
  await call('GET', '/auth/me', { expect: 401 });
  await call('POST', '/admin/departments', { token: t.admin, expect: 201, body: { name: 'CS', code: 'cs' } });
  assert.ok((await call('GET', '/admin/audit-logs', { token: t.admin })).length > 0);
});

test('US-02 courses and join codes', async () => {
  const c = await call('POST', '/courses', { token: t.teacher, expect: 201, body: { title: 'FSWD', code: 'CS-301L' } });
  ids.course = c._id;
  assert.match(c.joinCode, /^[A-Z0-9]{6}$/);
  for (const s of [t.s1, t.s2]) await call('POST', '/courses/join', { token: s, expect: 201, body: { joinCode: c.joinCode } });
  await call('POST', '/courses/join', { token: t.s1, expect: 409, body: { joinCode: c.joinCode } });
  assert.strictEqual((await call('GET', `/courses/${ids.course}/roster`, { token: t.teacher })).length, 2);
  await call('GET', `/courses/${ids.course}/roster`, { token: t.teacher2, expect: 403 });
});

test('US-03 and US-04 question bank and exam builder', async () => {
  ids.bank = (await call('POST', '/banks', { token: t.teacher, expect: 201, body: { courseId: ids.course, name: 'B' } }))._id;
  const add = (body, expect = 201) => call('POST', `/banks/${ids.bank}/questions`, { token: t.teacher, body, expect });
  for (let i = 1; i <= 4; i++) {
    await add({ type: 'mcq', topic: 'react', text: `Q${i}`, options: ['right', 'w1', 'w2'], correctAnswer: 'right', marks: 2 });
  }
  await add({ type: 'short_answer', topic: 'node', text: 'Explain', marks: 5 });
  await add({ type: 'mcq', topic: 'react', text: 'bad', options: ['a', 'b'], correctAnswer: 'z' }, 400);
  await call('GET', `/banks/${ids.bank}/questions`, { token: t.s1, expect: 403 });

  const body = {
    courseId: ids.course, bankId: ids.bank, title: 'Quiz', durationMin: 10, maxViolations: 3,
    opensAt: new Date(Date.now() - 60000), closesAt: new Date(Date.now() + 3600000),
    distribution: [{ topic: 'react', count: 9 }],
  };
  ids.exam = (await call('POST', '/exams', { token: t.teacher, expect: 201, body }))._id;
  await call('POST', `/exams/${ids.exam}/publish`, { token: t.teacher, expect: 400 });
  await call('PATCH', `/exams/${ids.exam}`, {
    token: t.teacher, body: { distribution: [{ topic: 'react', count: 2 }, { type: 'short_answer', count: 1 }] },
  });
  await call('POST', `/exams/${ids.exam}/publish`, { token: t.teacher });
});

test('US-05 and US-06 server timer, auto-save and resume', async () => {
  socket = connect(base, { auth: { token: t.teacher }, transports: ['websocket'] });
  await new Promise((r, j) => { socket.on('connect', r); socket.on('connect_error', j); });
  const ack = await new Promise((r) => socket.emit('monitor:join', ids.exam, r));
  assert.ok(ack.ok);

  const a = await call('POST', `/exams/${ids.exam}/attempts`, { token: t.s1, expect: 201 });
  ids.a1 = a.attemptId;
  ids.paper = a.questions;
  assert.strictEqual(a.questions.length, 3);
  assert.ok(a.remainingSeconds > 590 && a.remainingSeconds <= 600);
  assert.ok(!JSON.stringify(a).includes('correctAnswer'));

  const answers = a.questions.map((q) => ({ questionId: q.questionId, response: q.type === 'mcq' ? 'right' : 'my answer' }));
  await call('POST', `/attempts/${ids.a1}/autosave`, { token: t.s1, body: { answers, currentQuestion: 1 } });
  const resumed = await call('POST', `/exams/${ids.exam}/attempts`, { token: t.s1 });
  assert.strictEqual(resumed.attemptId, ids.a1);
  assert.strictEqual(resumed.answers.length, 3);
  await call('GET', `/attempts/${ids.a1}`, { token: t.s2, expect: 404 });
  await call('POST', `/attempts/${ids.a1}/autosave`, {
    token: t.s1, expect: 400, body: { answers: [{ questionId: ids.exam, response: 'x' }] },
  });
});

test('US-07, US-08, US-09 violations, snapshots and live monitor', async () => {
  const event = nextEvent('violation');
  const v = await call('POST', '/violation', { token: t.s1, expect: 201, body: { attemptId: ids.a1, type: 'tab_switch', weight: 0 } });
  assert.strictEqual(v.weight, 5);
  assert.strictEqual((await event).violationCount, 1);
  await call('POST', `/attempts/${ids.a1}/violations`, { token: t.s1, expect: 400, body: { type: 'toString' } });

  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const snap = await call('POST', `/attempts/${ids.a1}/snapshots`, {
    token: t.s1, expect: 201, body: { image: png, violationId: v.violationId },
  });
  await call('POST', `/attempts/${ids.a1}/snapshots`, { token: t.s1, expect: 400, body: { image: 'data:text/html;base64,PGI+' } });
  const imagePath = snap.imageUrl.replace('/api', '');
  assert.ok((await call('GET', imagePath, { token: t.teacher })).length > 20);
  await call('GET', imagePath, { token: t.teacher2, expect: 403 });

  const grid = await call('GET', `/exams/${ids.exam}/monitor`, { token: t.teacher });
  assert.strictEqual(grid.students[0].violationCount, 1);
  assert.strictEqual(grid.students[0].currentQuestion, 1);
});

test('US-07 violation limit auto-submits; US-10 grading, reports and results', async () => {
  for (const [type, last] of [['window_blur', false], ['copy_paste', true]]) {
    const v = await call('POST', `/attempts/${ids.a1}/violations`, { token: t.s1, expect: 201, body: { type } });
    assert.strictEqual(v.autoSubmitted, last);
  }
  await call('POST', `/attempts/${ids.a1}/autosave`, { token: t.s1, expect: 409, body: { answers: [] } });

  const report = await call('GET', `/attempts/${ids.a1}/report`, { token: t.teacher });
  assert.strictEqual(report.attempt.submitReason, 'violation_limit');
  assert.strictEqual(report.attempt.objectiveScore, 4);
  assert.strictEqual(report.violations.length, 3);
  assert.strictEqual(report.snapshots.length, 1);
  await call('POST', `/exams/${ids.exam}/publish-results`, { token: t.teacher, expect: 409 });
  assert.strictEqual((await call('GET', '/results/me', { token: t.s1 })).length, 0);

  const short = ids.paper.find((q) => q.type === 'short_answer').questionId;
  await call('PATCH', `/attempts/${ids.a1}/grade`, { token: t.teacher, expect: 400, body: { grades: [{ questionId: short, marks: 99 }] } });
  const g = await call('PATCH', `/attempts/${ids.a1}/grade`, {
    token: t.teacher, body: { grades: [{ questionId: short, marks: 4, feedback: 'Good' }] },
  });
  assert.strictEqual(g.totalScore, 8);
  await call('PATCH', `/attempts/${ids.a1}/risk`, { token: t.teacher, body: { level: 'high', note: 'reviewed' } });

  const pdf = await call('GET', `/attempts/${ids.a1}/report.pdf`, { token: t.teacher });
  assert.strictEqual(pdf.toString('utf8', 0, 4), '%PDF');
  const xlsx = await call('GET', `/exams/${ids.exam}/export.xlsx`, { token: t.teacher });
  assert.strictEqual(xlsx.toString('utf8', 0, 2), 'PK');

  await call('POST', `/exams/${ids.exam}/publish-results`, { token: t.teacher });
  assert.strictEqual((await call('GET', '/results/me', { token: t.s1 }))[0].totalScore, 8);
});

test('UC-05 admin security policy changes how violations are scored', async () => {
  const url = '/admin/security-policy';
  await call('GET', url, { token: t.teacher, expect: 403 });
  await call('PATCH', url, { token: t.admin, expect: 400, body: { violationWeights: { hacking: 1 } } });
  await call('PATCH', url, { token: t.admin, expect: 400, body: { riskThresholds: { medium: 50, high: 20 } } });
  const p = await call('PATCH', url, {
    token: t.admin, body: { violationWeights: { right_click: 40 }, riskThresholds: { high: 30 }, defaultMaxViolations: 9 },
  });
  assert.strictEqual(p.violationWeights.tab_switch, 5);
  assert.strictEqual((await call('GET', url, { token: t.admin })).violationWeights.right_click, 40);

  const exam = await call('POST', '/exams', {
    token: t.teacher, expect: 201,
    body: {
      courseId: ids.course, bankId: ids.bank, title: 'Policy', durationMin: 5,
      opensAt: new Date(Date.now() - 1000), closesAt: new Date(Date.now() + 600000),
      distribution: [{ topic: 'react', count: 1 }],
    },
  });
  assert.strictEqual(exam.maxViolations, 9);
  await call('POST', `/exams/${exam._id}/publish`, { token: t.teacher });
  const a = await call('POST', `/exams/${exam._id}/attempts`, { token: t.s1, expect: 201 });
  const v = await call('POST', `/attempts/${a.attemptId}/violations`, { token: t.s1, expect: 201, body: { type: 'right_click' } });
  assert.strictEqual(v.weight, 40);
  assert.strictEqual(v.riskLevel, 'high');
  await call('POST', `/attempts/${a.attemptId}/submit`, { token: t.s1 });
});

test('NFR-03 and NFR-04 expired attempts are swept; one attempt per student', async () => {
  const start = () => fetch(`${base}/api/exams/${ids.exam}/attempts`, {
    method: 'POST', headers: { Authorization: `Bearer ${t.s2}` },
  }).then((r) => r.json());
  const [first, second] = await Promise.all([start(), start()]);
  assert.strictEqual(first.attemptId, second.attemptId);
  await m.Attempt.updateOne({ _id: first.attemptId }, { endsAt: new Date(Date.now() - 1000) });
  assert.strictEqual(await sweepExpiredAttempts(), 1);
  const done = await m.Attempt.findById(first.attemptId);
  assert.strictEqual(done.status, 'submitted');
  assert.strictEqual(done.submitReason, 'time_expired');
  assert.strictEqual(await m.Attempt.countDocuments({ examId: ids.exam }), 2);
});
