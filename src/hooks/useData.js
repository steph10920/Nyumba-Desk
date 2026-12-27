import { notify } from "../popups";
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";

const TABLES = ["properties", "units", "tenants", "leases", "payments", "maintenance", "charges", "write_offs", "profiles", "invites", "messages", "workspace_settings", "mpesa_payments", "payment_requests"];

// Supabase returns at most 1000 rows per request, so read each table in pages
async function fetchAll(table) {
  const rows = [];
  for (;;) {
    let q = supabase.from(table).select("*").order("created_at", { ascending: false });
    if (table === "payments" || table === "charges") q = q.order("id");
    const { data, error } = await q.range(rows.length, rows.length + 999);
    if (error) return { rows, error };
    rows.push(...data);
    if (data.length < 1000) return { rows };
  }
}

// Without these, balances would be wrong, so never show a partial result
const CORE = ["units", "tenants", "leases", "payments", "charges", "write_offs", "profiles"];

export function useData(enabled) {
  const [d, setD] = useState(null);
  const reload = useCallback(async () => {
    const res = await Promise.all(TABLES.map(fetchAll));
    const failed = TABLES.findIndex((t, i) => CORE.includes(t) && res[i].error);
    if (failed >= 0) return notify(`Could not load ${TABLES[failed]}: ${res[failed].error.message}. Check your internet and refresh.`);
    // Units and properties are A to Z everywhere, with A2 before A10
    const byName = (a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true, sensitivity: "base" });
    for (const t of ["units", "properties"]) res[TABLES.indexOf(t)].rows.sort(byName);
    setD(Object.fromEntries(TABLES.map((t, i) => [t, res[i].rows])));
  }, []);
  useEffect(() => { if (enabled) reload(); else setD(null); }, [enabled, reload]);
  return { d, reload };
}