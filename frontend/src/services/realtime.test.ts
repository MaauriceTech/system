import { describe, it, expect, vi, beforeEach } from 'vitest';
import { realtime } from './realtime';
import { Message, ErrandStatus } from '../types';

describe('RealtimeService (T-4.5)', () => {
  beforeEach(() => {
    realtime.close();
  });

  it('delivers published messages to active subscribers', () => {
    const mockHandler = vi.fn();
    const unsubscribe = realtime.subscribe('message:created', mockHandler);

    const testMessage: Message = {
      id: 'msg_test_1',
      errandId: 'err_test_1',
      senderId: 'usr_cust_1',
      text: 'Hello from Nyeri town!',
      sentAt: '2026-10-31T10:00:00.000Z',
    };

    realtime.publish('message:created', { errandId: 'err_test_1', message: testMessage });

    expect(mockHandler).toHaveBeenCalledTimes(1);
    expect(mockHandler).toHaveBeenCalledWith({
      errandId: 'err_test_1',
      message: testMessage,
    });

    unsubscribe();
  });

  it('stops delivering events after unsubscribe is called', () => {
    const mockHandler = vi.fn();
    const unsubscribe = realtime.subscribe('errand:updated', mockHandler);

    realtime.publish('errand:updated', { errandId: 'err_test_2', status: 'accepted' as ErrandStatus });
    expect(mockHandler).toHaveBeenCalledTimes(1);

    unsubscribe();

    realtime.publish('errand:updated', { errandId: 'err_test_2', status: 'in_progress' as ErrandStatus });
    expect(mockHandler).toHaveBeenCalledTimes(1); // not called again
  });

  it('supports multiple listeners for the same event independently', () => {
    const handlerA = vi.fn();
    const handlerB = vi.fn();

    const unsubA = realtime.subscribe('errand:updated', handlerA);
    const unsubB = realtime.subscribe('errand:updated', handlerB);

    realtime.publish('errand:updated', { errandId: 'err_test_3', status: 'completed' as ErrandStatus });

    expect(handlerA).toHaveBeenCalledTimes(1);
    expect(handlerB).toHaveBeenCalledTimes(1);

    unsubA();

    realtime.publish('errand:updated', { errandId: 'err_test_3', status: 'confirmed' as ErrandStatus });

    expect(handlerA).toHaveBeenCalledTimes(1);
    expect(handlerB).toHaveBeenCalledTimes(2);

    unsubB();
  });
});

