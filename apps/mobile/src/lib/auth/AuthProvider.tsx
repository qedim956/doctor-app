import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ApiError, type AuthUser, type Session } from '@clinic/api-client';
import type {
  ChangePasswordInput,
  LoginInput,
  RegisterDoctorInput,
  RegisterPatientInput,
  ResetPasswordInput,
} from '@clinic/domain';
import { api, setSessionExpiredListener } from '../api';
import { secureTokenStore } from './secure-token-store';
import { unregisterPush } from '../push';
import { tr } from '../../i18n/translate';

export type AuthStatus = 'loading' | 'signedOut' | 'signedIn' | 'offline';

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  /** Shown on the login screen after an automatic sign-out. */
  notice: string | null;
  signIn: (input: LoginInput) => Promise<void>;
  registerPatient: (input: RegisterPatientInput) => Promise<void>;
  registerDoctor: (input: RegisterDoctorInput) => Promise<void>;
  signOut: () => Promise<void>;
  changePassword: (input: ChangePasswordInput) => Promise<void>;
  resetPassword: (input: ResetPasswordInput) => Promise<void>;
  retry: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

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

  /** Patients and doctors both use the app; the navigator picks the area by role. */
  const accept = useCallback(async (session: Pick<Session, 'user'>) => {
    setUser(session.user);
    setNotice(null);
    setStatus('signedIn');
  }, []);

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
    setSessionExpiredListener(() => signedOut(tr('common.sessionExpired')));
    return () => setSessionExpiredListener(null);
  }, [signedOut]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      notice,
      signIn: async (input) => accept(await api.auth.login(input)),
      registerPatient: async (input) => accept(await api.auth.registerPatient(input)),
      registerDoctor: async (input) => accept(await api.auth.registerDoctor(input)),
      signOut: async () => {
        await unregisterPush(); // while still signed in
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

/** User id of the signed-in doctor. Only use inside screens guarded for doctors. */
export function useDoctorId(): string {
  const { user } = useAuth();
  if (user?.role !== 'doctor') throw new Error('useDoctorId: no signed-in doctor');
  return user.id;
}
