import DataTable from "../components/DataTable";
import { find } from "../utils";

const KIND = { tenant: "Welcome", lease: "Tenancy details" };

export default function Messages({ d }) {
  const rows = [...d.messages].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <>
      <h2>WhatsApp messages</h2>
      <p className="sub">Messages sent to tenants automatically when you add a tenant or create a lease. Failed ones show the reason.</p>
      <DataTable
        rows={rows}
        empty="No messages yet. They appear here when you add a tenant or create a lease."
        search={(m) => `${find(d, "tenants", m.tenant_id)?.name || ""} ${m.to_phone || ""} ${m.status}`}
        cols={[
          ["Sent", (m) => m.created_at.slice(0, 16).replace("T", " ")],
          ["Tenant", (m) => find(d, "tenants", m.tenant_id)?.name || "–"],
          ["Message", (m) => KIND[m.kind] || m.kind],
          ["Phone", (m) => m.to_phone || "–"],
          ["Status", (m) => (m.status === "sent" ? "Sent" : <span className="warn">{m.status === "failed" ? "Failed" : "Skipped"}</span>)],
          ["Detail", (m) => m.error || "–"],
        ]}
      />
    </>
  );
}