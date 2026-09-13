import type { AuthUser } from "../lib/auth";
import { AuthForm } from "../components/AuthForm";

export function AuthPage({
  onAuthenticated,
}: {
  onAuthenticated: (user: AuthUser) => void;
}) {
  return (
    <div data-testid="auth-page">
      <AuthForm onAuthenticated={onAuthenticated} />
    </div>
  );
}
