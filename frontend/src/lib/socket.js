// Socket.io connection for live updates (teacher monitor and student exam page)
import { io } from 'socket.io-client';
import { SERVER_URL } from './api';

export function connectSocket() {
  return io(SERVER_URL, {
    auth: { token: localStorage.getItem('token') },
    transports: ['websocket', 'polling'],
  });
}
