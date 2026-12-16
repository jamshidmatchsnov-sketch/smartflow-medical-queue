import { useEffect, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import type { QueueSnapshot } from '../api/types';

export function useQueueSocket(
  queueId: string | null,
  token: string | null,
  onSnapshot: (snap: QueueSnapshot) => void,
) {
  const [connected, setConnected] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const onSnapshotRef = useRef(onSnapshot);

  useEffect(() => {
    onSnapshotRef.current = onSnapshot;
  }, [onSnapshot]);

  useEffect(() => {
    if (!token) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setConnected(false);
      return;
    }

    const socket = io({
      auth: { token },
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    const subscribe = () => {
      if (queueId) {
        socket.emit('queue.subscribe', { queueId });
      }
    };

    socket.on('connect', () => {
      setConnected(true);
      subscribe();
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('queue.snapshot', (snap: QueueSnapshot) => {
      onSnapshotRef.current(snap);
    });

    return () => {
      if (queueId) {
        socket.emit('queue.unsubscribe', { queueId });
      }
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [token, queueId]);

  return { connected };
}

