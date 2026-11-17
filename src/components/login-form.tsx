"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { Mail, KeyRound, Eye, EyeOff, ArrowRight } from "lucide-react";
import { Button, Notice } from "./ui";
export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    const fields = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: fields.get("email"),
          password: fields.get("password"),
        }),
      });
      if (response.ok) {
        router.replace("/");
        router.refresh();
        return;
      }
      setError(
        response.status === 429
          ? "Too many attempts. Please try again later."
          : response.status === 401
            ? "Invalid email or password."
            : "Unable to sign in. Please try again later.",
      );
    } catch {
      setError("Unable to connect. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="form-stack">
      <div>
        <label htmlFor="email">Email address</label>
        <div className="field-with-icon">
          <Mail size={15} />
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="username"
            maxLength={254}
            placeholder="you@example.com"
            spellCheck={false}
          />
        </div>
      </div>
      <div>
        <label htmlFor="password">Password</label>
        <div className="field-with-icon">
          <KeyRound size={15} />
          <input
            id="password"
            name="password"
            type={visible ? "text" : "password"}
            required
            autoComplete="current-password"
            maxLength={72}
            placeholder="Enter your password"
            className="pr-11!"
          />
          <button
            type="button"
            className="password-toggle icon-button"
            aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible(!visible)}
          >
            {visible ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
        </div>
      </div>
      {error && <Notice error>{error}</Notice>}
      <Button
        type="submit"
        variant="primary"
        loading={busy}
        className="mt-1 min-h-11! w-full"
      >
        {busy ? "Signing in…" : "Sign in to your workspace"}
        {!busy && <ArrowRight size={14} />}
      </Button>
    </form>
  );
}
