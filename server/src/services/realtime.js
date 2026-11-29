// Thin wrapper so services can push events without depending on the Socket.io setup
let io = null;

module.exports = {
  attach: (server) => { io = server; },
  toExam: (examId, event, payload) => io?.to(`exam:${examId}`).emit(event, payload),
  toAttempt: (attemptId, event, payload) => io?.to(`attempt:${attemptId}`).emit(event, payload),
};
