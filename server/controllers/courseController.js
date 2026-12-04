// US-02: courses and join codes
const { query, queryOne } = require('../config/db');
const { httpError, getMyCourse, isEnrolled, addAuditLog } = require('../utils/helpers');

// 6 random characters like K7PQ2M
function createJoinCode() {
  const characters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += characters[Math.floor(Math.random() * characters.length)];
  }
  return code;
}

async function createCourse(req, res) {
  const { title, code, departmentId } = req.body;
  const course = await queryOne(
    `INSERT INTO courses (title, code, department_id, teacher_id, join_code)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [title, code, departmentId, req.user.id, createJoinCode()],
  );
  await addAuditLog(req.user, `created course ${course.code}`);
  res.status(201).json(course);
}

// Teacher sees own courses, student sees joined courses
async function getMyCourses(req, res) {
  if (req.user.role === 'student') {
    const courses = await query(
      `SELECT c.id, c.title, c.code FROM courses c
       JOIN enrollments e ON e.course_id = c.id
       WHERE e.user_id = $1 ORDER BY c.id`,
      [req.user.id],
    );
    return res.json(courses);
  }
  if (req.user.role === 'teacher') {
    return res.json(await query('SELECT * FROM courses WHERE teacher_id = $1 ORDER BY id', [req.user.id]));
  }
  res.json(await query('SELECT * FROM courses ORDER BY id')); // admin
}

async function updateCourse(req, res) {
  const course = await getMyCourse(req.user, req.params.id);
  const { title, code } = req.body;
  const updated = await queryOne(
    'UPDATE courses SET title = COALESCE($1, title), code = COALESCE($2, code) WHERE id = $3 RETURNING *',
    [title, code, course.id],
  );
  res.json(updated);
}

// Only an empty course can be deleted (no exams, banks or assignments)
async function deleteCourse(req, res) {
  const course = await getMyCourse(req.user, req.params.id);
  try {
    await query('DELETE FROM courses WHERE id = $1', [course.id]);
  } catch (err) {
    if (err.code === '23503') throw httpError(409, 'Delete the exams, question banks and assignments of this course first');
    throw err;
  }
  await addAuditLog(req.user, `deleted course ${course.code}`);
  res.json({ message: 'Course deleted' });
}

async function joinCourse(req, res) {
  const joinCode = String(req.body.joinCode || '').toUpperCase();
  const course = await queryOne('SELECT * FROM courses WHERE join_code = $1', [joinCode]);
  if (!course) throw httpError(404, 'Wrong join code');

  if (await isEnrolled(req.user.id, course.id)) throw httpError(409, 'You already joined this course');

  await query('INSERT INTO enrollments (user_id, course_id) VALUES ($1, $2)', [req.user.id, course.id]);
  res.status(201).json({ message: `Joined ${course.title}`, courseId: course.id });
}

// List of students in a course
// Teacher removes a student from the course. Their old exam attempts and submissions are kept.
async function removeStudent(req, res) {
  const course = await getMyCourse(req.user, req.params.id);
  const removed = await queryOne(
    'DELETE FROM enrollments WHERE course_id = $1 AND user_id = $2 RETURNING user_id',
    [course.id, req.params.studentId],
  );
  if (!removed) throw httpError(404, 'This student is not in the course');
  await addAuditLog(req.user, `removed student ${req.params.studentId} from ${course.title}`);
  res.json({ message: 'Student removed from the course' });
}

async function getRoster(req, res) {
  const course = await getMyCourse(req.user, req.params.id);
  const students = await query(
    `SELECT u.id, u.name, u.email, u.roll_no, e.joined_at
     FROM enrollments e JOIN users u ON u.id = e.user_id
     WHERE e.course_id = $1 ORDER BY u.roll_no`,
    [course.id],
  );
  res.json(students);
}

module.exports = { createCourse, getMyCourses, updateCourse, deleteCourse, joinCourse, getRoster, removeStudent };
