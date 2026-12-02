import { apiRequest } from './client';

export const reportApi = {
  create: (formData) =>
    apiRequest('/api/reports', {
      method: 'POST',
      body: formData,
    }),

  listAdmin: (params = {}) => {
    const query = new URLSearchParams();
    if (params.status) query.set('status', params.status);
    if (params.category) query.set('category', params.category);
    const qs = query.toString();
    return apiRequest(`/api/admin/reports${qs ? `?${qs}` : ''}`);
  },

  updateAdmin: (id, body) =>
    apiRequest(`/api/admin/reports/${id}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  removeAdmin: (id) =>
    apiRequest(`/api/admin/reports/${id}`, {
      method: 'DELETE',
    }),
};
