import { apiRequest } from './client';

export const collabApi = {
  list: () => apiRequest('/api/collabs'),
  get: (id) => apiRequest(`/api/collabs/${id}`),
};
