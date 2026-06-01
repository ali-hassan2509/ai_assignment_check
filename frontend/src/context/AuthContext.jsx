import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

function getStoredUser() {
  const storedUser = localStorage.getItem('user');
  return storedUser ? JSON.parse(storedUser) : null;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(getStoredUser);
  const [loading, setLoading] = useState(true);

  const syncStoredUser = useCallback((nextUser) => {
    if (nextUser) {
      localStorage.setItem('user', JSON.stringify(nextUser));
    } else {
      localStorage.removeItem('user');
    }
    setUser(nextUser);
  }, []);

  const refreshCurrentUser = useCallback(async () => {
    const token = localStorage.getItem('accessToken');
    if (!token) {
      syncStoredUser(null);
      setLoading(false);
      return null;
    }

    try {
      const response = await api.get('/auth/me/');
      syncStoredUser(response.data);
      return response.data;
    } catch (error) {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('refreshToken');
      syncStoredUser(null);
      throw error;
    } finally {
      setLoading(false);
    }
  }, [syncStoredUser]);

  useEffect(() => {
    refreshCurrentUser().catch(() => null);
  }, [refreshCurrentUser]);

  const login = useCallback(async (payload) => {
    const response = await api.post('/auth/login/', payload);
    localStorage.setItem('accessToken', response.data.access);
    localStorage.setItem('refreshToken', response.data.refresh);
    syncStoredUser(response.data.user);
    setLoading(false);
    return response.data.user;
  }, [syncStoredUser]);

  const logout = useCallback(() => {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    syncStoredUser(null);
  }, [syncStoredUser]);

  const value = useMemo(
    () => ({
      user,
      loading,
      login,
      logout,
      refreshCurrentUser,
      setUser: syncStoredUser,
    }),
    [user, loading, login, logout, refreshCurrentUser, syncStoredUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
