// Axios client for the ExamGuard backend. Every request carries the login token.
import axios from 'axios';

export const SERVER_URL = (import.meta.env.VITE_SERVER_URL || 'http://localhost:5000').replace(/\/$/, '');
export const API_URL = `${SERVER_URL}/api`;

const api = axios.create({ baseURL: API_URL });

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// 401 = not logged in / token expired / logged out on another device -> back to the login page
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !err.config.url.startsWith('/auth/login')) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (window.location.pathname !== '/login') window.location.href = '/login';
    }
    return Promise.reject(err);
  },
);

// The backend always answers errors with { message }
export function errorMessage(err) {
  return err?.response?.data?.message || err?.message || 'Something went wrong';
}

// Downloads (PDF / Excel) need the token, so a plain <a href> does not work
export async function download(path, fileName) {
  const res = await api.get(path, { responseType: 'blob' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(res.data);
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export default api;
