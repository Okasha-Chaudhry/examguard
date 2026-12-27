// Socket.io connection for live updates (teacher monitor and student exam page)
import { io } from 'socket.io-client';
import { getToken, SERVER_URL } from './api';

export function connectSocket() {
  return io(SERVER_URL, {
    auth: { token: getToken() },
    transports: ['websocket', 'polling'],
  });
}
