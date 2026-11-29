const { Server } = require('socket.io');
const env = require('../config/env');
const { userFromToken } = require('../middleware/auth');
const { ownedExam, studentAttempt } = require('../services/access');
const realtime = require('../services/realtime');

const cookieToken = (header = '') => /(?:^|;\s*)token=([^;]+)/.exec(header)?.[1];

function initSockets(httpServer) {
  const io = new Server(httpServer, { cors: { origin: env.clientUrl, credentials: true } });

  io.use(async (socket, next) => {
    try {
      socket.data.user = await userFromToken(socket.handshake.auth?.token || cookieToken(socket.handshake.headers.cookie));
      next();
    } catch (err) {
      next(new Error(err.message));
    }
  });

  io.on('connection', (socket) => {
    const { user } = socket.data;
    const reply = (ack, body) => typeof ack === 'function' && ack(body);

    // Teacher subscribes to an exam's live feed
    socket.on('monitor:join', async (examId, ack) => {
      try {
        if (user.role === 'student') throw new Error('Not allowed');
        const exam = await ownedExam(user, examId);
        await socket.join(`exam:${exam._id}`);
        reply(ack, { ok: true });
      } catch (err) {
        reply(ack, { ok: false, error: err.message });
      }
    });

    // Student announces presence so the teacher sees Active / Disconnected
    socket.on('attempt:join', async (attemptId, ack) => {
      try {
        const attempt = await studentAttempt(user, attemptId);
        socket.data.attempt = { id: String(attempt._id), examId: String(attempt.examId) };
        await socket.join(`attempt:${attempt._id}`);
        if (attempt.status === 'in_progress') {
          realtime.toExam(attempt.examId, 'attempt:status', {
            attemptId: String(attempt._id), studentId: String(user._id), status: 'active',
          });
        }
        reply(ack, { ok: true });
      } catch (err) {
        reply(ack, { ok: false, error: err.message });
      }
    });

    socket.on('disconnect', () => {
      const a = socket.data.attempt;
      if (a) realtime.toExam(a.examId, 'attempt:status', { attemptId: a.id, studentId: String(user._id), status: 'disconnected' });
    });
  });

  realtime.attach(io);
  return io;
}

module.exports = initSockets;
