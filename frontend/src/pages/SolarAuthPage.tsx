import type { AuthUser } from "../lib/auth";
import { SolarAuthForm } from "../components/SolarAuthForm";

export function SolarAuthPage({
  onAuthenticated,
}: {
  onAuthenticated: (user: AuthUser) => void;
}) {
  return (
    <main className="solar-auth-page" data-testid="solar-auth-page">
      <SolarAuthForm onAuthenticated={onAuthenticated} />
    </main>
  );
}
