// Logged-in user, kept with the token in localStorage (Remember me) or sessionStorage
import { createContext, useContext, useState } from 'react';
import api, { clearSession, getStoredUser, storeSession } from './api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getStoredUser);

  // remember: keep the login after the browser closes. Left out = keep the current choice.
  function saveSession({ token, user: newUser }, remember) {
    storeSession(token, newUser, remember);
    setUser(newUser);
  }

  async function login(email, password, remember = true) {
    const { data } = await api.post('/auth/login', { email, password });
    saveSession(data, remember);
    return data.user;
  }

  async function register(body) {
    const { data } = await api.post('/auth/register', body);
    saveSession(data, true);
    return data.user;
  }

  async function logout() {
    try {
      await api.post('/auth/logout');
    } catch {
      // the token may already be invalid; log out locally anyway
    }
    clearSession();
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
