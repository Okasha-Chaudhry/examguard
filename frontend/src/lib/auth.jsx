// Logged-in user, kept in localStorage together with the token
import { createContext, useContext, useState } from 'react';
import api from './api';

const AuthContext = createContext(null);

function readUser() {
  try {
    return JSON.parse(localStorage.getItem('user'));
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(readUser);

  function saveSession({ token, user: newUser }) {
    if (token) localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(newUser));
    setUser(newUser);
  }

  async function login(email, password) {
    const { data } = await api.post('/auth/login', { email, password });
    saveSession(data);
    return data.user;
  }

  async function register(body) {
    const { data } = await api.post('/auth/register', body);
    saveSession(data);
    return data.user;
  }

  async function logout() {
    try {
      await api.post('/auth/logout');
    } catch {
      // the token may already be invalid; log out locally anyway
    }
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  }

  function updateUser(newUser) {
    saveSession({ user: newUser });
  }

  return (
    <AuthContext.Provider value={{ user, login, register, logout, updateUser, saveSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

export function homePath(role) {
  if (role === 'admin') return '/admin';
  if (role === 'teacher') return '/teacher';
  return '/student';
}
