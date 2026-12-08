import { io } from 'socket.io-client';
import { SOCKET_ORIGIN, getAccessToken } from './apiClient.js';

let socketInstance = null;

export function getSocket() {
  if (!socketInstance) {
    socketInstance = io(SOCKET_ORIGIN, {
      autoConnect: false,
      withCredentials: false,
      transports: ['websocket', 'polling'],
      auth: (cb) => {
        cb({ token: getAccessToken() || undefined });
      },
    });
  }
  return socketInstance;
}

export function reconnectSocketWithFreshAuth() {
  const s = getSocket();
  if (s.connected) s.disconnect();
  s.connect();
}
