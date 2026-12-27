// Axios client for the ExamGuard backend. Every request carries the login token.
import axios from 'axios';

export const SERVER_URL = (import.meta.env.VITE_SERVER_URL || 'http://localhost:5000').replace(/\/$/, '');
export const API_URL = `${SERVER_URL}/api`;

const api = axios.create({ baseURL: API_URL });

// Login session. "Remember me" keeps it in localStorage (stays after the browser closes),
// otherwise sessionStorage (gone when the browser closes).
function sessionStore() {
  return localStorage.getItem('token') ? localStorage : sessionStorage;
}
export function getToken() {
  return localStorage.getItem('token') || sessionStorage.getItem('token');
}
export function getStoredUser() {
  try {
    return JSON.parse(localStorage.getItem('user') || sessionStorage.getItem('user'));
  } catch {
    return null;
  }
}
// remember: true / false at login; left out (e.g. a new token after a password change) keeps the current choice
export function storeSession(token, user, remember) {
  let store = sessionStore();
  if (token) {
    if (remember !== undefined) store = remember ? localStorage : sessionStorage;
    clearSession();
    store.setItem('token', token);
  }
  store.setItem('user', JSON.stringify(user));
}
export function clearSession() {
  for (const store of [localStorage, sessionStorage]) {
    store.removeItem('token');
    store.removeItem('user');
  }
}

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// 401 = not logged in / token expired / logged out on another device -> back to the login page
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && !err.config.url.startsWith('/auth/login')) {
      clearSession();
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
