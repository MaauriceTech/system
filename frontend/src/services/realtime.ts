import { Message, ErrandStatus, Notification } from '../types';

export interface RealtimeEvents {
  'message:created': { errandId: string; message: Message };
  'errand:updated': { errandId: string; status: ErrandStatus };
  'notification:created': { notification: Notification };
  'payment:updated': {
    paymentId: string;
    checkoutRequestId: string;
    outcome: 'success' | 'failed' | 'cancelled';
  };
}

type EventKey = keyof RealtimeEvents;
type Handler<T> = (data: T) => void;
type InternalHandler = (data: unknown) => void;

class RealtimeService {
  private listeners: Map<EventKey, Set<InternalHandler>> = new Map();
  private channel: BroadcastChannel | null = null;
  private channelName = 'nec_realtime_broadcast_v1';

  constructor() {
    this.initBroadcastChannel();
  }

  private initBroadcastChannel(): void {
    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel(this.channelName);
        this.channel.onmessage = (event: MessageEvent) => {
          if (event.data && typeof event.data === 'object' && 'type' in event.data) {
            const { type, payload } = event.data;
            this.emitLocal(type as EventKey, payload);
          }
        };
      } catch {
        // Fallback for environments where BroadcastChannel creation fails
        this.channel = null;
      }
    }
  }

  /**
   * Subscribe to a realtime event. Returns an unsubscribe function.
   */
  subscribe<K extends EventKey>(event: K, handler: Handler<RealtimeEvents[K]>): () => void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }

    const set = this.listeners.get(event)!;
    const internal = handler as InternalHandler;
    set.add(internal);

    return () => {
      set.delete(internal);
      if (set.size === 0) {
        this.listeners.delete(event);
      }
    };
  }

  /**
   * Publish an event to all local subscribers and across tabs via BroadcastChannel.
   */
  publish<K extends EventKey>(event: K, payload: RealtimeEvents[K], broadcast = true): void {
    // 1. Emit to local listeners
    this.emitLocal(event, payload);

    // 2. Broadcast to other open browser tabs
    if (broadcast && this.channel) {
      try {
        this.channel.postMessage({ type: event, payload });
      } catch {
        // Ignore channel post failures in isolated contexts
      }
    }
  }

  private emitLocal<K extends EventKey>(event: K, payload: RealtimeEvents[K]): void {
    const handlers = this.listeners.get(event);
    if (handlers) {
      handlers.forEach((handler) => {
        try {
          handler(payload);
        } catch (err) {
          console.error(`Error in realtime handler for ${String(event)}:`, err);
        }
      });
    }
  }

  /**
   * Clean up broadcast channel resources (useful in testing).
   */
  close(): void {
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    this.listeners.clear();
  }
}

export const realtime = new RealtimeService();
