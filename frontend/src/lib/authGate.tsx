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

type RequireAuthOptions = {
  reason?: string;
  then?: () => void;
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
  const pendingRef = useRef<(() => void) | null>(null);
  const userRef = useRef(user);
  userRef.current = user;

  const openAuth = useCallback((nextReason?: string) => {
    setReason(nextReason ?? null);
    setOpen(true);
  }, []);

  const requireAuth = useCallback(
    (options?: RequireAuthOptions) => {
      if (userRef.current) {
        options?.then?.();
        return true;
      }
      pendingRef.current = options?.then ?? null;
      setReason(options?.reason ?? null);
      setOpen(true);
      return false;
    },
    [],
  );

  const handleAuthenticated = useCallback(
    (next: AuthUser) => {
      onAuthenticated(next);
      setOpen(false);
      setReason(null);
      const then = pendingRef.current;
      pendingRef.current = null;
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
      <AuthModal
        open={open}
        reason={reason}
        onClose={() => {
          pendingRef.current = null;
          setOpen(false);
        }}
        onAuthenticated={handleAuthenticated}
      />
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
