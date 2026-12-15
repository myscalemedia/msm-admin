"use client";
import { useActionState } from "react";
import { installSchemaAction } from "@/lib/actions/setup";
import { Submit, FormMessage } from "@/components/forms";

export default function InstallButton() {
  const [state, action] = useActionState(installSchemaAction, null);
  return (
    <form action={action} className="stack" style={{ gap: 10 }}>
      <FormMessage state={state} />
      <div><Submit pendingText="Creating tables…">Create the database tables</Submit></div>
    </form>
  );
}
