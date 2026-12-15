"use client";
// Small form pieces shared by many pages.
import { useFormStatus } from "react-dom";
import Icon from "./Icon";

export function Submit({ children, className = "btn btn--primary", pendingText, ...rest }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending} {...rest}>
      {pending ? pendingText || "Working…" : children}
    </button>
  );
}

export function FormMessage({ state }) {
  if (!state) return null;
  if (state.error) return <div className="alert alert--bad" role="alert"><Icon name="alert" />{state.error}</div>;
  if (state.warning) return <div className="alert alert--warn" role="status"><Icon name="alert" />{state.warning}</div>;
  if (state.message) return <div className="alert alert--good" role="status"><Icon name="checkCircle" />{state.message}</div>;
  return null;
}
