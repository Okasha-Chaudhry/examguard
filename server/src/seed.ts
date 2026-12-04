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

  const course = await db.queryOne(
    `INSERT INTO courses (title, code, join_code, teacher_id)
     VALUES ('Full Stack Web Development', 'CS-301L', 'FSWD26', $1) RETURNING *`,
    [teacher.id],
  );
  await db.query('INSERT INTO enrollments (user_id, course_id) VALUES ($1, $2)', [student.id, course.id]);
  const bank = await db.queryOne(
    "INSERT INTO question_banks (course_id, name, created_by) VALUES ($1, 'Web Basics', $2) RETURNING *",
    [course.id, teacher.id],
  );

  const questions = [
    { type: 'mcq', topic: 'react', text: 'Which hook stores state?', options: ['useState', 'useRef', 'useMemo'], correctAnswer: 'useState', marks: 1 },
    { type: 'mcq', topic: 'node', text: 'Which system uses require()?', options: ['CommonJS', 'ES Modules', 'AMD'], correctAnswer: 'CommonJS', marks: 1 },
    { type: 'true_false', topic: 'node', text: 'Node.js runs outside the browser.', options: ['True', 'False'], correctAnswer: 'True', marks: 1 },
    { type: 'short_answer', topic: 'express', text: 'What is middleware?', options: [], correctAnswer: null, marks: 5 },
  ];
  for (const q of questions) {
    await db.query(
      `INSERT INTO questions (bank_id, type, topic, text, options, correct_answer, marks)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [bank.id, q.type, q.topic, q.text, q.options, q.correctAnswer, q.marks],
    );
  }

  const distribution = [{ type: 'mcq', count: 2 }, { type: 'true_false', count: 1 }, { type: 'short_answer', count: 1 }];
  await db.query(
    `INSERT INTO exams (course_id, bank_id, title, duration_min, opens_at, closes_at, distribution, is_published)
     VALUES ($1, $2, 'Demo Quiz', 30, now(), now() + interval '30 days', $3, TRUE)`,
    [course.id, bank.id, JSON.stringify(distribution)],
  );

  await db.query(
    `INSERT INTO assignments (course_id, title, description, rubric, max_marks, due_at, is_published)
     VALUES ($1, 'REST APIs', 'Explain what a REST API is and give one example of each HTTP method.',
       '4 marks for a correct definition, 1 mark for each correct method example (GET, POST, PUT, DELETE), 2 marks for clarity.',
       10, now() + interval '30 days', TRUE)`,
    [course.id],
  );

  console.log('Demo data created. Password for all users: Password123');
  await db.pool.end();
}

seed().catch((err) => {
  console.log(err.message);
  process.exit(1);
});
