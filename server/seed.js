// Run once with "npm run seed" to create the first users and one demo exam
require('dotenv').config({ quiet: true });
const bcrypt = require('bcryptjs');
const { pool, query, queryOne, connectDB } = require('./config/db');

async function seed() {
  await connectDB(); // also creates the tables

  if (await queryOne("SELECT id FROM users WHERE email = 'admin@examguard.test'")) {
    console.log('Demo data already exists');
    return pool.end();
  }

  const passwordHash = await bcrypt.hash('Password123', 10);
  const addUser = (name, email, role, rollNo) => queryOne(
    'INSERT INTO users (name, email, role, roll_no, password_hash) VALUES ($1, $2, $3, $4, $5) RETURNING *',
    [name, email, role, rollNo, passwordHash],
  );
  await addUser('Demo Admin', 'admin@examguard.test', 'admin', null);
  const teacher = await addUser('Demo Teacher', 'teacher@examguard.test', 'teacher', null);
  const student = await addUser('Demo Student', 'student@examguard.test', 'student', '000001');

  const course = await queryOne(
    `INSERT INTO courses (title, code, join_code, teacher_id)
     VALUES ('Full Stack Web Development', 'CS-301L', 'FSWD26', $1) RETURNING *`,
    [teacher.id],
  );
  await query('INSERT INTO enrollments (user_id, course_id) VALUES ($1, $2)', [student.id, course.id]);
  const bank = await queryOne(
    "INSERT INTO question_banks (course_id, name, created_by) VALUES ($1, 'Web Basics', $2) RETURNING *",
    [course.id, teacher.id],
  );

  const questions = [
    ['mcq', 'react', 'Which hook stores state?', ['useState', 'useRef', 'useMemo'], 'useState', 1],
    ['mcq', 'node', 'Which system uses require()?', ['CommonJS', 'ES Modules', 'AMD'], 'CommonJS', 1],
    ['true_false', 'node', 'Node.js runs outside the browser.', ['True', 'False'], 'True', 1],
    ['short_answer', 'express', 'What is middleware?', [], null, 5],
  ];
  for (const [type, topic, text, options, correctAnswer, marks] of questions) {
    await query(
      `INSERT INTO questions (bank_id, type, topic, text, options, correct_answer, marks)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [bank.id, type, topic, text, options, correctAnswer, marks],
    );
  }

  const distribution = [{ type: 'mcq', count: 2 }, { type: 'true_false', count: 1 }, { type: 'short_answer', count: 1 }];
  await query(
    `INSERT INTO exams (course_id, bank_id, title, duration_min, opens_at, closes_at, distribution, is_published)
     VALUES ($1, $2, 'Demo Quiz', 30, now(), now() + interval '30 days', $3, TRUE)`,
    [course.id, bank.id, JSON.stringify(distribution)],
  );

  await query(
    `INSERT INTO assignments (course_id, title, description, rubric, max_marks, due_at, is_published)
     VALUES ($1, 'REST APIs', 'Explain what a REST API is and give one example of each HTTP method.',
       '4 marks for a correct definition, 1 mark for each correct method example (GET, POST, PUT, DELETE), 2 marks for clarity.',
       10, now() + interval '30 days', TRUE)`,
    [course.id],
  );

  console.log('Demo data created. Password for all users: Password123');
  await pool.end();
}

seed().catch((err) => {
  console.log(err.message);
  process.exit(1);
});
