import { apiRequest } from './client.js';

// One small object per resource, so pages read like sentences: incidentsApi.changeStatus(...)

export const usersApi = {
  list: () => apiRequest('/users'),
};

export const servicesApi = {
  list: () => apiRequest('/services'),
  create: (input) => apiRequest('/services', { method: 'POST', body: input }),
  update: (id, changes) => apiRequest(`/services/${id}`, { method: 'PATCH', body: changes }),
  remove: (id) => apiRequest(`/services/${id}`, { method: 'DELETE' }),
};

export const incidentsApi = {
  // filters: { status, severity, service, assignee, q, page, limit } — empty values are left out.
  list: (filters = {}) => {
    const query = new URLSearchParams(
      Object.entries(filters).filter(([, value]) => value !== '' && value != null),
    );
    return apiRequest(`/incidents?${query}`);
  },
  get: (id) => apiRequest(`/incidents/${id}`),
  create: (input) => apiRequest('/incidents', { method: 'POST', body: input }),
  update: (id, changes) => apiRequest(`/incidents/${id}`, { method: 'PATCH', body: changes }),
  changeStatus: (id, input) =>
    apiRequest(`/incidents/${id}/status`, { method: 'POST', body: input }),
  addNote: (id, message) =>
    apiRequest(`/incidents/${id}/notes`, { method: 'POST', body: { message } }),
};

export const statsApi = {
  dashboard: () => apiRequest('/stats'),
};

// AI suggestions (phase 9). Each returns { suggestion } where suggestion is null when the AI
// had nothing usable. The AI never saves anything: people decide what to keep.
export const aiApi = {
  status: () => apiRequest('/ai/status'),
  triage: (report) => apiRequest('/ai/triage', { method: 'POST', body: report }),
  postmortem: (incidentId) =>
    apiRequest(`/incidents/${incidentId}/ai/postmortem`, { method: 'POST' }),
  summary: (incidentId) => apiRequest(`/incidents/${incidentId}/ai/summary`, { method: 'POST' }),
};
