"use client";
import { useActionState } from "react";
import { createOwner } from "@/lib/actions/auth";
import { Submit, FormMessage } from "@/components/forms";

export default function OwnerForm() {
  const [state, action] = useActionState(createOwner, null);
  return (
    <form action={action} className="stack" style={{ gap: 10, maxWidth: 420 }}>
      <FormMessage state={state} />
      <label className="field"><span>Your name</span><input className="input" name="name" autoComplete="name" defaultValue={state?.name || ""} /></label>
      <label className="field"><span>Email</span><input className="input" type="email" name="email" autoComplete="username" required defaultValue={state?.email || ""} /></label>
      <label className="field"><span>Password</span><input className="input" type="password" name="password" autoComplete="new-password" minLength={10} required /><small>At least 10 characters. A short sentence works well.</small></label>
      <label className="field"><span>Password again</span><input className="input" type="password" name="confirm" autoComplete="new-password" minLength={10} required /></label>
      <div><Submit pendingText="Creating…">Create my account</Submit></div>
    </form>
  );
}
