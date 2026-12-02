/**
 * API service adapter.
 * Re-exports the live HTTP client (api) as mockApi to maintain 100% backwards
 * compatibility with existing component imports without massive diff churn.
 */
import { api } from './api';

export { api };
export const mockApi = api;

export let enableMockDelay = false;
export function setMockDelay(_enable: boolean): void {
  enableMockDelay = false;
}
