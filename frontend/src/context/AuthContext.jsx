import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../api/client.js';

const AuthContext = createContext(null);

export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  DELEGATE_AFFAIRS_TEAM: 'DELEGATE_AFFAIRS_TEAM',
};

const ROLE_PERMS = {
  PARTICIPANTS_VIEW: [ROLES.SUPER_ADMIN, ROLES.DELEGATE_AFFAIRS_TEAM],
  PARTICIPANTS_CREATE_EDIT: [ROLES.SUPER_ADMIN],
  PARTICIPANTS_UPLOAD_DOCS: [ROLES.SUPER_ADMIN],
  PARTICIPANTS_DELETE: [ROLES.SUPER_ADMIN],
  VERIFICATION_MANAGE: [ROLES.SUPER_ADMIN, ROLES.DELEGATE_AFFAIRS_TEAM],
  ATTENDANCE_MARK: [ROLES.SUPER_ADMIN, ROLES.DELEGATE_AFFAIRS_TEAM],
  ATTENDANCE_CORRECT: [ROLES.SUPER_ADMIN],
  HOSPITALITY_MANAGE: [ROLES.SUPER_ADMIN, ROLES.DELEGATE_AFFAIRS_TEAM],
  REPORTS_VIEW_EXPORT: [ROLES.SUPER_ADMIN],
  USERS_MANAGE: [ROLES.SUPER_ADMIN],
  DESKS_MANAGE: [ROLES.SUPER_ADMIN],
  SETTINGS_MANAGE: [ROLES.SUPER_ADMIN],
  AUDIT_LOGS_VIEW: [ROLES.SUPER_ADMIN],
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [inactivityMinutes, setInactivityMinutes] = useState(30);
  const [timeoutMessage, setTimeoutMessage] = useState('');
  const lastActivityRef = useRef(Date.now());

  const fetchMe = useCallback(async () => {
    try {
      const data = await apiRequest('/api/auth/me');
      setUser(data.user);
      if (data.inactivityMinutes) {
        setInactivityMinutes(data.inactivityMinutes);
      }
      setTimeoutMessage('');
    } catch (err) {
      if (err?.data?.code === 'INACTIVITY_TIMEOUT') {
        setTimeoutMessage('You were logged out automatically due to inactivity.');
      }
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  const logout = useCallback(async (reason = '') => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setUser(null);
    if (reason) setTimeoutMessage(reason);
  }, []);

  useEffect(() => {
    if (!user) return;
    lastActivityRef.current = Date.now();

    const bump = () => {
      lastActivityRef.current = Date.now();
    };

    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, bump, { passive: true }));

    const interval = setInterval(async () => {
      const inactiveMs = Date.now() - lastActivityRef.current;
      if (inactiveMs >= inactivityMinutes * 60 * 1000) {
        await logout(`Session timed out after ${inactivityMinutes} minutes of inactivity.`);
      } else if (inactiveMs < 60000) {
        apiRequest('/api/auth/heartbeat', { method: 'POST' }).catch((err) => {
          if (err?.status === 401) {
            setUser(null);
            setTimeoutMessage('Session expired. Please log in again.');
          }
        });
      }
    }, 30000);

    return () => {
      clearInterval(interval);
      events.forEach((ev) => window.removeEventListener(ev, bump));
    };
  }, [user, inactivityMinutes, logout]);

  const login = async (userId, password) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      body: { userId, password },
    });
    setUser(data.user);
    if (data.inactivityMinutes) setInactivityMinutes(data.inactivityMinutes);
    setTimeoutMessage('');
    lastActivityRef.current = Date.now();
    return data.user;
  };

  const can = useCallback(
    (permission) => {
      if (!user) return false;
      const allowed = ROLE_PERMS[permission];
      if (!allowed) return false;
      return allowed.includes(user.role);
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        inactivityMinutes,
        timeoutMessage,
        login,
        logout,
        can,
        refreshUser: fetchMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
