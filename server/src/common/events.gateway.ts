// Socket.io: live updates between the teacher's monitor and the student's exam page (US-09)
import {
  ConnectedSocket, MessageBody, OnGatewayDisconnect, OnGatewayInit, SubscribeMessage, WebSocketGateway, WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { DatabaseService } from '../database/database.service';
import { AccessService } from './access.service';
import { TokenService } from './token.service';

@WebSocketGateway({ cors: { origin: '*' } })
export class EventsGateway implements OnGatewayInit, OnGatewayDisconnect {
  @WebSocketServer() server: Server;

  constructor(private db: DatabaseService, private access: AccessService, private tokens: TokenService) {}

  // Only logged in users can connect
  afterInit(server: Server) {
    server.use(async (socket, next) => {
      try {
        socket.data.user = await this.tokens.getUserFromToken(socket.handshake.auth.token);
        next();
      } catch (err) {
        next(err);
      }
    });
  }

  // Send an event to all teachers watching this exam
  sendToTeacher(examId: number, event: string, data: any) {
    if (this.server) this.server.to(`exam:${examId}`).emit(event, data);
  }

  // Send an event to the student doing this attempt (e.g. "you are blocked")
  sendToStudent(attemptId: number, event: string, data: any) {
    if (this.server) this.server.to(`attempt:${attemptId}`).emit(event, data);
  }

  // Teacher starts watching an exam. The answer goes back to the teacher's callback.
  @SubscribeMessage('monitor:join')
  async monitorJoin(@ConnectedSocket() socket: Socket, @MessageBody() examId: any) {
    try {
      if (socket.data.user.role === 'student') throw new Error('Not allowed');
      await this.access.getMyExam(socket.data.user, examId);
      socket.join(`exam:${examId}`);
      return { ok: true };
    } catch (err) {
      return { ok: false, message: err.message };
    }
  }

  // Student opens the exam page and says "I am online"
  @SubscribeMessage('attempt:join')
  async attemptJoin(@ConnectedSocket() socket: Socket, @MessageBody() attemptId: any) {
    const attempt = await this.db.queryOne(
      'SELECT * FROM attempts WHERE id = $1 AND student_id = $2',
      [attemptId, socket.data.user.id],
    ).catch(() => null);
    if (!attempt || attempt.status === 'submitted') return;

    socket.data.attempt = attempt;
    socket.join(`attempt:${attempt.id}`); // so the teacher's block / resume reaches this page
    await this.access.markSeen(attempt.id).catch(() => {});
    this.sendToTeacher(attempt.examId, 'attempt:status', { attemptId: attempt.id, status: 'online' });
  }

  // Student page sends this every few seconds while it is open
  @SubscribeMessage('attempt:heartbeat')
  async heartbeat(@ConnectedSocket() socket: Socket) {
    if (socket.data.attempt) await this.access.markSeen(socket.data.attempt.id).catch(() => {});
  }

  handleDisconnect(socket: Socket) {
    const attempt = socket.data.attempt;
    if (attempt) this.sendToTeacher(attempt.examId, 'attempt:status', { attemptId: attempt.id, status: 'disconnected' });
  }
}
