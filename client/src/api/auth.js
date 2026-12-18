import { apiRequest } from './client.js';

export const authApi = {
  register: (input) => apiRequest('/auth/register', { method: 'POST', body: input }),
  login: (input) => apiRequest('/auth/login', { method: 'POST', body: input }),
  me: () => apiRequest('/auth/me'),
};
