import { LockKeyhole } from "lucide-react";
import { getEnv } from "@/lib/env";
import { LoginForm } from "@/components/login-form";
import { BrandMark } from "@/components/brand-mark";
export default function LoginPage() {
  const name = getEnv().APP_NAME;
  return (
    <main className="login-page">
      <div className="login-container">
        <div className="login-brand">
          <BrandMark />
          <span>{name}</span>
        </div>
        <section className="login-card">
          <div className="login-intro">
            <h1>Sign in to your workspace</h1>
            <p>Manage contacts, send emails, and track delivery.</p>
          </div>
          <LoginForm />
        </section>
        <p className="login-footnote">
          <LockKeyhole size={11} />
          Private workspace. Owner access only.
        </p>
      </div>
    </main>
  );
}
