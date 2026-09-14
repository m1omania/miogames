import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AuthUser } from "./auth";
import { AuthModal } from "../components/AuthModal";
import {
  isMiogamesTelegramUi,
  isTelegramClientLikely,
  trySilentTelegramLogin,
} from "./telegramAuth";

type RequireAuthOptions = {
  reason?: string;
  then?: () => void;
  onFail?: () => void;
};

type AuthGateValue = {
  user: AuthUser | null;
  requireAuth: (options?: RequireAuthOptions) => boolean;
  openAuth: (reason?: string) => void;
};

const AuthGateContext = createContext<AuthGateValue | null>(null);

export function AuthGateProvider({
  user,
  onAuthenticated,
  children,
}: {
  user: AuthUser | null;
  onAuthenticated: (user: AuthUser) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const [silentBusy, setSilentBusy] = useState(false);
  const pendingRef = useRef<(() => void) | null>(null);
  const failRef = useRef<(() => void) | null>(null);
  const userRef = useRef(user);
  userRef.current = user;
  const silentInFlight = useRef<Promise<AuthUser | null> | null>(null);

  const runSilent = useCallback(async (): Promise<AuthUser | null> => {
    if (!isTelegramClientLikely()) return null;
    if (userRef.current) return userRef.current;
    if (!silentInFlight.current) {
      silentInFlight.current = trySilentTelegramLogin().finally(() => {
        silentInFlight.current = null;
      });
    }
    return silentInFlight.current;
  }, []);

  const openAuth = useCallback(
    (nextReason?: string) => {
      if (userRef.current) return;
      // Mini App: never show login modal — only silent initData.
      if (isMiogamesTelegramUi()) {
        setSilentBusy(true);
        void runSilent().then((next) => {
          setSilentBusy(false);
          if (next) onAuthenticated(next);
        });
        return;
      }
      setReason(nextReason ?? null);
      setOpen(true);
    },
    [onAuthenticated, runSilent],
  );

  const requireAuth = useCallback(
    (options?: RequireAuthOptions) => {
      if (userRef.current) {
        options?.then?.();
        return true;
      }
      pendingRef.current = options?.then ?? null;
      failRef.current = options?.onFail ?? null;

      if (isMiogamesTelegramUi()) {
        setSilentBusy(true);
        void runSilent().then((next) => {
          setSilentBusy(false);
          if (next) {
            onAuthenticated(next);
            const then = pendingRef.current;
            pendingRef.current = null;
            failRef.current = null;
            window.setTimeout(() => then?.(), 0);
            return;
          }
          const onFail = failRef.current;
          pendingRef.current = null;
          failRef.current = null;
          onFail?.();
        });
        return false;
      }

      setReason(options?.reason ?? null);
      setOpen(true);
      return false;
    },
    [onAuthenticated, runSilent],
  );

  const handleAuthenticated = useCallback(
    (next: AuthUser) => {
      onAuthenticated(next);
      setOpen(false);
      setReason(null);
      const then = pendingRef.current;
      pendingRef.current = null;
      failRef.current = null;
      window.setTimeout(() => then?.(), 0);
    },
    [onAuthenticated],
  );

  const value = useMemo(
    () => ({ user, requireAuth, openAuth }),
    [user, requireAuth, openAuth],
  );

  return (
    <AuthGateContext.Provider value={value}>
      {children}
      {silentBusy ? (
        <div className="miogames-tg-silent-overlay" aria-live="polite" aria-busy="true">
          <div className="auth-loading-dots" aria-hidden>
            <span />
            <span />
            <span />
          </div>
        </div>
      ) : null}
      {/* Auth modal only in web browser — Telegram uses silent login. */}
      {!isMiogamesTelegramUi() ? (
        <AuthModal
          open={open}
          reason={reason}
          onClose={() => {
            pendingRef.current = null;
            const onFail = failRef.current;
            failRef.current = null;
            setOpen(false);
            onFail?.();
          }}
          onAuthenticated={handleAuthenticated}
        />
      ) : null}
    </AuthGateContext.Provider>
  );
}

export function useAuthGate(): AuthGateValue {
  const ctx = useContext(AuthGateContext);
  if (!ctx) {
    return {
      user: null,
      requireAuth: () => false,
      openAuth: () => undefined,
    };
  }
  return ctx;
}
