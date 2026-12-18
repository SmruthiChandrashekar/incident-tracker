import { useCallback, useEffect, useMemo, useState } from 'react';
import { authApi } from '../api/auth.js';
import { setUnauthorizedHandler, tokenStore } from '../api/client.js';
import { AuthContext } from './AuthContext.js';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // With a saved token we must ask the server who it belongs to before showing any page.
  const [checking, setChecking] = useState(() => Boolean(tokenStore.get()));
  // A message for the login page, e.g. "Session expired, please log in again".
  const [notice, setNotice] = useState('');

  const startSession = useCallback(({ user: loggedIn, token }) => {
    tokenStore.set(token);
    setUser(loggedIn);
    setNotice('');
  }, []);

  const logout = useCallback((message = '') => {
    tokenStore.clear();
    setUser(null);
    setNotice(message);
  }, []);

  // When any request says the token is no longer valid, log out and explain why.
  useEffect(() => {
    setUnauthorizedHandler((error) => logout(error.message));
  }, [logout]);

  // On page load: turn a saved token back into a user.
  useEffect(() => {
    if (!tokenStore.get()) return;
    authApi
      .me()
      .then(({ user: current }) => setUser(current))
      // A 401 is already handled by the unauthorized handler; other errors (server down)
      // leave the user logged out, and the login page will show its own error on retry.
      .catch(() => {})
      .finally(() => setChecking(false));
  }, []);

  const login = useCallback(
    async (credentials) => startSession(await authApi.login(credentials)),
    [startSession],
  );

  const register = useCallback(
    async (details) => startSession(await authApi.register(details)),
    [startSession],
  );

  const value = useMemo(
    () => ({ user, checking, notice, login, register, logout }),
    [user, checking, notice, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
