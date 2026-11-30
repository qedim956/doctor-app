import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, type AuthUser, type Session } from '@clinic/api-client';
import type { ChangePasswordInput, LoginInput, ResetPasswordInput } from '@clinic/domain';
import { api, setSessionExpiredListener } from '../api';
import { secureTokenStore } from './secure-token-store';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn' | 'offline';

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  /** Shown on the login screen after an automatic sign-out. */
  notice: string | null;
  signIn: (input: LoginInput) => Promise<void>;
  signOut: () => Promise<void>;
  changePassword: (input: ChangePasswordInput) => Promise<void>;
  resetPassword: (input: ResetPasswordInput) => Promise<void>;
  retry: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const DOCTOR_NOTICE = 'Bu tətbiq xəstələr üçündür. Həkimlər veb paneldən istifadə edir.';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const signedOut = useCallback((message: string | null = null) => {
    setUser(null);
    setNotice(message);
    setStatus('signedOut');
  }, []);

  /** Accept a session only for patients; a doctor account is signed out right away. */
  const accept = useCallback(
    async (session: Pick<Session, 'user'>) => {
      if (session.user.role !== 'patient') {
        await api.auth.logout().catch(() => undefined);
        signedOut(DOCTOR_NOTICE);
        return;
      }
      setUser(session.user);
      setNotice(null);
      setStatus('signedIn');
    },
    [signedOut],
  );

  // Restore the session on app start.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!(await secureTokenStore.get())) {
        if (!cancelled) signedOut();
        return;
      }
      try {
        const me = await api.auth.me();
        if (!cancelled) await accept({ user: me });
      } catch (e) {
        if (cancelled) return;
        if (e instanceof ApiError) signedOut(); // tokens rejected
        else setStatus('offline'); // keep tokens, let the user retry
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt, accept, signedOut]);

  useEffect(() => {
    setSessionExpiredListener(() => signedOut('Sessiya bitib, yenidən daxil olun.'));
    return () => setSessionExpiredListener(null);
  }, [signedOut]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      notice,
      signIn: async (input) => accept(await api.auth.login(input)),
      signOut: async () => {
        await api.auth.logout().catch(() => undefined); // local tokens are cleared anyway
        signedOut();
      },
      changePassword: async (input) => accept(await api.auth.changePassword(input)),
      resetPassword: async (input) => accept(await api.auth.resetPassword(input)),
      retry: () => {
        setStatus('loading');
        setAttempt((n) => n + 1);
      },
    }),
    [status, user, notice, accept, signedOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

/** Patient id of the signed-in user. Only use inside screens guarded for signed-in patients. */
export function usePatientId(): string {
  const { user } = useAuth();
  if (!user?.patientId) throw new Error('usePatientId: no signed-in patient');
  return user.patientId;
}
