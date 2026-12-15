"use client";
import { useActionState } from "react";
import Link from "next/link";
import { signIn } from "@/lib/actions/auth";
import { Submit, FormMessage } from "@/components/forms";

export default function LoginForm({ next, notice }) {
  const [state, action] = useActionState(signIn, null);
  return (
    <form action={action} className="stack" noValidate>
      {state ? <FormMessage state={state} /> : notice}
      <input type="hidden" name="next" value={next || "/"} />
      <label className="field"><span>Email</span>
        <input className="input" type="email" name="email" autoComplete="username" required defaultValue={state?.email || ""} autoFocus />
      </label>
      <label className="field"><span>Password</span>
        <input className="input" type="password" name="password" autoComplete="current-password" required />
      </label>
      <Submit pendingText="Signing in…">Sign in</Submit>
      <Link href="/forgot-password" className="link" style={{ fontSize: 14 }}>Forgot your password?</Link>
    </form>
  );
}
