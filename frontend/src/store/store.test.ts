import { describe, it, expect, beforeEach } from 'vitest';
import { useAppStore } from './index';
import { createTestUser } from '../test/factories';

describe('AppStore & Persistence (T-1.4)', () => {
  beforeEach(() => {
    useAppStore.getState().clearState();
  });

  it('initializes with clean empty collections and no seed data', () => {
    const state = useAppStore.getState();
    expect(state.users).toEqual([]);
    expect(state.profiles).toEqual([]);
    expect(state.errands).toEqual([]);
    expect(state.notifications).toEqual([]);
    expect(state.messages).toEqual([]);
  });

  it('updates session and persists it', () => {
    const testUser = createTestUser({ role: 'admin', email: 'real.admin@example.com' });
    const testSession = {
      user: testUser,
      token: 'session_token_123',
    };
    useAppStore.getState().setSession(testSession);
    expect(useAppStore.getState().currentSession?.user.email).toBe('real.admin@example.com');
    expect(useAppStore.getState().currentSession?.token).toBe('session_token_123');
  });

  it('clears state cleanly', () => {
    const testUser = createTestUser();
    useAppStore.getState().setUsers([testUser]);
    expect(useAppStore.getState().users.length).toBe(1);

    useAppStore.getState().clearState();
    expect(useAppStore.getState().users.length).toBe(0);
    expect(useAppStore.getState().currentSession).toBeNull();
  });
});
