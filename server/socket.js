// Socket.io: live updates for the teacher's monitoring screen (US-09)
const { Server } = require('socket.io');

let io;

// Send an event to all teachers watching this exam
function sendToTeacher(examId, event, data) {
  if (io) io.to(`exam:${examId}`).emit(event, data);
}

function setupSocket(server) {
  // required here (not at the top) to avoid files requiring each other in a circle
  const { getUserFromToken } = require('./middleware/auth');
  const { getMyExam } = require('./utils/helpers');
  const Attempt = require('./models/Attempt');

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

    // Student says "I am online"
    socket.on('attempt:join', async (attemptId) => {
      const attempt = await Attempt.findOne({ _id: attemptId, studentId: socket.user._id }).catch(() => null);
      if (!attempt || attempt.status === 'submitted') return;
      socket.attempt = attempt;
      sendToTeacher(attempt.examId, 'attempt:status', { attemptId: attempt._id, status: 'active' });
    });

    socket.on('disconnect', () => {
      if (socket.attempt) {
        sendToTeacher(socket.attempt.examId, 'attempt:status', { attemptId: socket.attempt._id, status: 'disconnected' });
      }
    });
  });
}

module.exports = { setupSocket, sendToTeacher };
