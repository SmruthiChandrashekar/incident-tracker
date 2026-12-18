import { aiApi } from '../api/resources.js';
import { useApi } from './useApi.js';

// True only when the server has an AI key. Until we know (or if asking fails), it's false,
// so the AI buttons simply don't appear and the page works as normal.
export function useAiEnabled() {
  const status = useApi(() => aiApi.status(), []);
  return status.data?.enabled === true;
}
