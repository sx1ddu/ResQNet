import { getSocket } from '../lib/socketClient.js';
import { RealtimeProvider, useConnection } from '../features/realtime/RealtimeProvider.jsx';

export function SocketProvider({ children }) {
  return <RealtimeProvider>{children}</RealtimeProvider>;
}

export function useSocket() {
  const { connected, lastEventAt } = useConnection();
  return { socket: getSocket(), connected, lastEventAt };
}
