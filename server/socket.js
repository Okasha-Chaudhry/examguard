// Socket.io: live updates between the teacher's monitor and the student's exam page (US-09)
const { Server } = require('socket.io');
const { getUserFromToken } = require('./middleware/auth');
const { getMyExam, markSeen } = require('./utils/helpers');
const { queryOne } = require('./config/db');

let io;

// Send an event to all teachers watching this exam
function sendToTeacher(examId, event, data) {
  if (io) io.to(`exam:${examId}`).emit(event, data);
}

// Send an event to the student doing this attempt (e.g. "you are blocked")
function sendToStudent(attemptId, event, data) {
  if (io) io.to(`attempt:${attemptId}`).emit(event, data);
}

// The student's own attempt, if it is not submitted yet
async function getOpenAttempt(user, attemptId) {
  const attempt = await queryOne(
    'SELECT * FROM attempts WHERE id = $1 AND student_id = $2',
    [attemptId, user.id],
  ).catch(() => null);
  if (!attempt || attempt.status === 'submitted') return null;
  return attempt;
}

function setupSocket(server) {
  io = new Server(server, { cors: { origin: '*' } });

  // Only logged in users can connect
  io.use(async (socket, next) => {
    try {
      socket.user = await getUserFromToken(socket.handshake.auth.token);
      next();
    } catch (err) {
      next(err);
    }
  });

  io.on('connection', (socket) => {
    // Teacher starts watching an exam
    socket.on('monitor:join', async (examId, reply) => {
      try {
        if (socket.user.role === 'student') throw new Error('Not allowed');
        await getMyExam(socket.user, examId);
        socket.join(`exam:${examId}`);
        reply?.({ ok: true });
      } catch (err) {
        reply?.({ ok: false, message: err.message });
      }
    });

    // Student opens the exam page and says "I am online"
    socket.on('attempt:join', async (attemptId) => {
      const attempt = await getOpenAttempt(socket.user, attemptId);
      if (!attempt) return;
      socket.attempt = attempt;
      socket.join(`attempt:${attempt.id}`); // so the teacher's block / resume reaches this page
      await markSeen(attempt.id).catch(() => {});
      sendToTeacher(attempt.examId, 'attempt:status', { attemptId: attempt.id, status: 'online' });
    });

    // Student page sends this every few seconds while it is open
    socket.on('attempt:heartbeat', async () => {
      if (socket.attempt) await markSeen(socket.attempt.id).catch(() => {});
    });

    socket.on('disconnect', () => {
      if (socket.attempt) {
        sendToTeacher(socket.attempt.examId, 'attempt:status', { attemptId: socket.attempt.id, status: 'disconnected' });
      }
    });
  });
}

module.exports = { setupSocket, sendToTeacher, sendToStudent };
