import Link from "next/link";
import Icon from "@/components/Icon";
import { ClientForm } from "@/components/clients";
import { requireAdmin } from "@/lib/auth";

export const metadata = { title: "Add client" };
export default async function NewClient() {
  await requireAdmin();
  return (
    <main className="page" style={{ maxWidth: 860 }}>
      <Link href="/clients" className="btn btn--ghost btn--sm" style={{ marginBottom: 12 }}><Icon name="back" />Clients</Link>
      <section className="panel"><div className="panel__head"><h2>Add a client</h2></div><div className="panel__body"><ClientForm /></div></section>
    </main>
  );
}
