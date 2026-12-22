// Run once with "npm run seed" to create the first users and one demo exam
import * as dotenv from 'dotenv';
import * as bcrypt from 'bcryptjs';
import { DatabaseService } from './database/database.service';

dotenv.config({ quiet: true }); // read .env

async function seed() {
  const db = new DatabaseService();
  await db.connect(); // also creates the tables

  if (await db.queryOne("SELECT id FROM users WHERE email = 'admin@examguard.test'")) {
    console.log('Demo data already exists');
    return db.pool.end();
  }

  const passwordHash = await bcrypt.hash('Password123', 10);
  async function addUser(name: string, email: string, role: string, rollNo: string) {
    return db.queryOne(
      'INSERT INTO users (name, email, role, roll_no, password_hash) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [name, email, role, rollNo, passwordHash],
    );
  }
  await addUser('Demo Admin', 'admin@examguard.test', 'admin', null);
  const teacher = await addUser('Demo Teacher', 'teacher@examguard.test', 'teacher', null);
  const student = await addUser('Demo Student', 'student@examguard.test', 'student', '000001');
  const students = [student];
  for (const [name, roll] of [['Ahmed Khan', '241902'], ['Fatima Noor', '241915'], ['Sara Bilal', '241928']]) {
    const email = name.toLowerCase().split(' ')[0] + '@examguard.test';
    students.push(await addUser(name, email, 'student', roll));
  }

  const department = await db.queryOne(
    "INSERT INTO departments (name, code) VALUES ('Computer Science', 'CS') RETURNING *",
  );
  await db.query('UPDATE users SET department_id = $1', [department.id]);

  const course = await db.queryOne(
    `INSERT INTO courses (title, code, join_code, teacher_id, department_id, semester)
     VALUES ('Full Stack Web Development', 'CS-301L', 'FSWD26', $1, $2, 'Fall 2026') RETURNING *`,
    [teacher.id, department.id],
  );
  for (const s of students) {
    await db.query("INSERT INTO enrollments (user_id, course_id, section) VALUES ($1, $2, 'A')", [s.id, course.id]);
  }
  const bank = await db.queryOne(
    "INSERT INTO question_banks (course_id, name, created_by) VALUES ($1, 'Web Basics', $2) RETURNING *",
    [course.id, teacher.id],
  );

  const questions = [
    { type: 'mcq', topic: 'react', difficulty: 'easy', text: 'Which hook stores state in a function component?', options: ['useState', 'useRef', 'useMemo', 'useId'], correctAnswer: 'useState', marks: 1 },
    { type: 'mcq', topic: 'react', difficulty: 'medium', text: 'Which hook runs code after the component renders?', options: ['useEffect', 'useState', 'useContext', 'useReducer'], correctAnswer: 'useEffect', marks: 1 },
    { type: 'true_false', topic: 'react', difficulty: 'easy', text: 'In React, props are read-only inside the child component.', options: ['True', 'False'], correctAnswer: 'True', marks: 1 },
    { type: 'mcq', topic: 'node', difficulty: 'easy', text: 'Which module system uses require()?', options: ['CommonJS', 'ES Modules', 'AMD', 'UMD'], correctAnswer: 'CommonJS', marks: 1 },
    { type: 'true_false', topic: 'node', difficulty: 'easy', text: 'Node.js runs JavaScript outside the browser.', options: ['True', 'False'], correctAnswer: 'True', marks: 1 },
    { type: 'mcq', topic: 'node', difficulty: 'hard', text: 'Which part of Node.js runs callbacks when I/O finishes?', options: ['The event loop', 'The V8 garbage collector', 'npm', 'The REPL'], correctAnswer: 'The event loop', marks: 2 },
    { type: 'mcq', topic: 'databases', difficulty: 'medium', text: 'Which index best enforces one attempt per student per exam?', options: ['A unique index on (exam_id, student_id)', 'A single index on student_id', 'A text index on status', 'No index, check it in React'], correctAnswer: 'A unique index on (exam_id, student_id)', marks: 2 },
    { type: 'true_false', topic: 'databases', difficulty: 'medium', text: 'Parameterised SQL queries help prevent SQL injection.', options: ['True', 'False'], correctAnswer: 'True', marks: 1 },
    { type: 'mcq', topic: 'express', difficulty: 'medium', text: 'Which HTTP status code means "Created"?', options: ['201', '200', '204', '301'], correctAnswer: '201', marks: 1 },
    { type: 'short_answer', topic: 'express', difficulty: 'medium', text: 'What is middleware in Express? Give one example.', options: [], correctAnswer: null, marks: 5 },
    { type: 'short_answer', topic: 'security', difficulty: 'hard', text: 'Explain how a server-controlled timer stops a student from getting extra time.', options: [], correctAnswer: null, marks: 5 },
  ];
  for (const q of questions) {
    await db.query(
      `INSERT INTO questions (bank_id, type, topic, difficulty, text, options, correct_answer, marks)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [bank.id, q.type, q.topic, q.difficulty, q.text, q.options, q.correctAnswer, q.marks],
    );
  }

  const distribution = [
    { topic: 'react', count: 2 }, { topic: 'node', count: 2 }, { topic: 'databases', count: 1 }, { type: 'short_answer', count: 1 },
  ];
  await db.query(
    `INSERT INTO exams (course_id, bank_id, title, duration_min, opens_at, closes_at, distribution, is_published, max_violations)
     VALUES ($1, $2, 'Demo Quiz', 30, now(), now() + interval '30 days', $3, TRUE, 8)`,
    [course.id, bank.id, JSON.stringify(distribution)],
  );

  await db.query(
    `INSERT INTO assignments (course_id, title, description, rubric, max_marks, due_at, is_published)
     VALUES ($1, 'REST APIs', 'Explain what a REST API is and give one example of each HTTP method.',
       '4 marks for a correct definition, 1 mark for each correct method example (GET, POST, PUT, DELETE), 2 marks for clarity.',
       10, now() + interval '30 days', TRUE)`,
    [course.id],
  );

  await db.query(
    `INSERT INTO announcements (course_id, teacher_id, title, body) VALUES
     ($1, $2, 'Welcome to CS-301L', 'The Demo Quiz is open for 30 days. Keep your webcam on and stay in full screen during the quiz.')`,
    [course.id, teacher.id],
  );

  console.log('Demo data created. Password for all users: Password123');
  await db.pool.end();
}

seed().catch((err) => {
  console.log(err.message);
  process.exit(1);
});
