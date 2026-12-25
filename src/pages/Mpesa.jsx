import { useEffect, useState } from "react";
import { supabase } from "../supabase";
import DataTable from "../components/DataTable";
import { activeLeases, allocate, find, leaseName, leaseStats, money, unitName } from "../utils";

const STATUS = { matched: "Recorded", assigned: "Assigned by hand", unmatched: "Needs assigning" };

function Assign({ d, row, reload, setErr }) {
  const [lease, setLease] = useState("");
  const go = async () => {
    const l = find(d, "leases", lease);
    if (!l) return;
    const s = leaseStats(l, d.payments, d.charges, d.write_offs);
    const parts = allocate(Number(row.amount), {
      rent: s.parts.rent.balance, garbage: s.parts.garbage.balance, water: s.parts.water.balance, other: s.parts.other.balance,
    });
    const paid_on = row.paid_on || row.created_at.slice(0, 10);
    const { error } = await supabase.from("payments").insert(
      parts.map((p) => ({ lease_id: lease, type: p.type, amount: p.amount, paid_on, method: "M-Pesa", reference: row.trans_id })),
    );
    if (error) return setErr(error.message);
    const { error: e2 } = await supabase.from("mpesa_payments").update({ status: "assigned", lease_id: lease }).eq("id", row.id);
    if (e2) return setErr(e2.message);
    setErr("");
    reload();
  };
  return (
    <>
      <select value={lease} onChange={(e) => setLease(e.target.value)}>
        <option value="">Assign to…</option>
        {activeLeases(d).map((l) => <option key={l.id} value={l.id}>{leaseName(d, l)}</option>)}
      </select>
      <button className="link act" disabled={!lease} onClick={go}>Assign</button>
    </>
  );
}

export default function Mpesa({ d, reload, me }) {
  const isAdmin = me.role === "admin";
  const canCodes = ["admin", "manager"].includes(me.role);
  const cfg = d.workspace_settings[0] || {};
  const [paybill, setPaybill] = useState(cfg.paybill_number || "");
  const [key, setKey] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState(null);
  const [provider, setProvider] = useState("kcb");
  const [isecret, setIsecret] = useState("");
  const [ihas, setIhas] = useState(false);
  const [imode, setImode] = useState(cfg.intasend_mode || "test");

  useEffect(() => {
    if (!isAdmin) return;
    supabase.rpc("ensure_mpesa_key").then(({ data, error }) => (error ? setErr(error.message) : setKey(data)));
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) supabase.rpc("has_intasend_secret").then(({ data }) => setIhas(!!data));
  }, [isAdmin]);

  const hookUrl = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/pay-hook`;
  const saveIntasend = async () => {
    const typed = isecret.trim();
    if (typed) {
      const { error } = await supabase.rpc("set_intasend_secret", { secret: typed });
      if (error) return setErr(error.message);
      setIhas(true);
      setIsecret("");
    }
    const { error } = await supabase.from("workspace_settings").upsert({ owner_id: me.owner_id, intasend_mode: imode, intasend_connected: ihas || !!typed });
    if (error) return setErr(error.message);
    setErr("");
    setMsg({ ok: true, text: "Online payments settings saved." });
    reload();
  };

  const base = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/pay-confirm?k=${key}`;
  const validateUrl = `${base}&t=validate`;
  const registerBody = JSON.stringify({ ShortCode: paybill.trim() || "YOUR_PAYBILL_NUMBER", ResponseType: "Completed", ConfirmationURL: base, ValidationURL: validateUrl }, null, 2);
  const copy = (text) => navigator.clipboard.writeText(text).then(() => setMsg({ ok: true, text: "Copied." }));

  const savePaybill = async () => {
    const { error } = await supabase.from("workspace_settings").upsert({ owner_id: me.owner_id, paybill_number: paybill.trim() });
    if (error) return setErr(error.message);
    setErr("");
    setMsg({ ok: true, text: "Paybill number saved." });
    reload();
  };

  const makeCodes = async () => {
    const taken = new Set(d.units.map((u) => (u.pay_code || "").toLowerCase()).filter(Boolean));
    let made = 0;
    for (const u of d.units.filter((x) => !x.pay_code)) {
      const prop = find(d, "properties", u.property_id);
      const base = `${(prop?.name || "").replace(/[^a-z0-9]/gi, "").slice(0, 3).toUpperCase()}${u.name.replace(/[^a-z0-9]/gi, "").toUpperCase()}`;
      let code = base || "UNIT";
      let n = 2;
      while (taken.has(code.toLowerCase())) code = `${base}${n++}`;
      taken.add(code.toLowerCase());
      const { error } = await supabase.from("units").update({ pay_code: code }).eq("id", u.id);
      if (error) return setErr(error.message);
      made++;
    }
    setErr("");
    setMsg({ ok: true, text: made ? `Created ${made} pay code${made === 1 ? "" : "s"}.` : "Every unit already has a pay code." });
    reload();
  };

  const unmatched = d.mpesa_payments.filter((p) => p.status === "unmatched");
  const recent = [...d.mpesa_payments].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 50);

  return (
    <>
      <h2>M-Pesa payments</h2>
      <p className="sub">Tenants pay your Paybill with their unit's pay code as the account number. Payments are recorded here automatically.</p>
      {err && <p className="err">{err}</p>}
      {msg && <p className={msg.ok ? "ok" : "err"}>{msg.text}</p>}

      {isAdmin && (
        <details className="guide" open={!cfg.paybill_number && !cfg.intasend_connected}>
          <summary>Connect automatic payments</summary>
          <p style={{ margin: "10px 0 4px" }}>
            <button className={provider === "intasend" ? "btn small" : "link act"} onClick={() => setProvider("intasend")}>Any bank (IntaSend)</button>{" "}
            <button className={provider === "kcb" ? "btn small" : "link act"} onClick={() => setProvider("kcb")}>KCB Paybill</button>{" "}
            <button className={provider === "safaricom" ? "btn small" : "link act"} onClick={() => setProvider("safaricom")}>Safaricom Paybill</button>
          </p>

          {provider === "intasend" ? (
            <>
              <ol>
                <li>Create an account at intasend.com and complete their business verification. Payments reach your IntaSend wallet, and you choose how to pay out to your bank there.</li>
                <li>Paste your IntaSend secret key below. It is stored on the server and never shown again.</li>
                <li>In your IntaSend dashboard, add a webhook using the address and challenge shown below.</li>
                <li>On the Reminders page, use "Request M-Pesa payment". The tenant approves a prompt on their phone, and the payment is recorded here automatically.</li>
              </ol>
              <label className="tpl">IntaSend secret key
                <input type="password" autoComplete="off" value={isecret} onChange={(e) => setIsecret(e.target.value)}
                  placeholder={ihas ? "Saved. Leave blank to keep it" : "Paste your secret key"} />
              </label>
              <label className="tpl">Mode
                <select value={imode} onChange={(e) => setImode(e.target.value)}>
                  <option value="test">Test (sandbox, no real money)</option>
                  <option value="live">Live</option>
                </select>
              </label>
              <button className="btn small" style={{ marginTop: 8 }} onClick={saveIntasend}>Save</button>
              {key && (
                <>
                  <label className="tpl">Webhook address<input readOnly value={hookUrl} /></label>
                  <button className="link act" onClick={() => copy(hookUrl)}>Copy address</button>
                  <label className="tpl">Webhook challenge<input readOnly value={key} /></label>
                  <button className="link act" onClick={() => copy(key)}>Copy challenge</button>
                </>
              )}
            </>
          ) : (
            <>
              <label className="tpl">Your Paybill number
                <input value={paybill} onChange={(e) => setPaybill(e.target.value)} placeholder="e.g. 522522 for KCB, or your own Paybill" />
              </label>
              <button className="btn small" style={{ marginTop: 8 }} onClick={savePaybill} disabled={!paybill.trim()}>Save Paybill number</button>

              {provider === "kcb" ? (
                <ol>
                  <li>Deploy the <b>pay-confirm</b> function in Supabase (without JWT verification).</li>
                  <li>Ask KCB to send payment notifications (their Instant Payment Notification service) to the address below. KCB needs your KCB account number or Vooma Till, a request letter signed by the account signatories, and this address.</li>
                  <li>Tenants pay with your KCB account number and the unit's pay code as the reference. Confirm the exact format with KCB. Put it in Settings, under payment instructions, writing {"{code}"} where the pay code goes.</li>
                </ol>
              ) : (
                <ol>
                  <li>Deploy the <b>pay-confirm</b> function in Supabase (without JWT verification).</li>
                  <li>Register the two addresses with Safaricom's Register URL API, using the request body below.</li>
                  <li>Make a small test payment with a unit's pay code as the account number.</li>
                </ol>
              )}

              {key ? (
                <>
                  <label className="tpl">Your notification address
                    <input readOnly value={base} />
                  </label>
                  <button className="link act" onClick={() => copy(base)}>Copy address</button>
                  {provider === "safaricom" && (
                    <>
                      <label className="tpl">Register URL request body
                        <textarea rows={8} readOnly value={registerBody} />
                      </label>
                      <button className="link act" onClick={() => copy(registerBody)}>Copy request body</button>
                    </>
                  )}
                </>
              ) : <p className="sub">Preparing your secure address…</p>}
            </>
          )}
        </details>
      )}

      <div className="titlerow gap"><h2>Pay codes</h2>{canCodes && <button className="link act" onClick={makeCodes}>Create missing pay codes</button>}</div>
      <p className="sub">The account number a tenant types when paying. You can change any code by editing the unit.</p>
      <DataTable
        rows={d.units}
        empty="No units yet."
        search={(u) => `${unitName(d, u)} ${u.pay_code || ""}`}
        cols={[["Unit", (u) => unitName(d, u)], ["Pay code", (u) => u.pay_code || <span className="muted">None yet</span>]]}
      />

      <h2 className="gap">Payments that need assigning ({unmatched.length})</h2>
      <p className="sub">These arrived with an account number that matched no unit with an active lease. Choose the right lease and assign.</p>
      <DataTable
        rows={unmatched}
        empty="Nothing waiting. Every payment found its unit."
        cols={[
          ["Date", (p) => p.paid_on || p.created_at.slice(0, 10)],
          ["M-Pesa code", (p) => p.trans_id],
          ["Amount", (p) => money(p.amount)],
          ["Account typed", (p) => p.account_ref || "–"],
          ["Paid by", (p) => p.payer_name || p.msisdn || "–"],
        ]}
        actions={(p) => <Assign d={d} row={p} reload={reload} setErr={setErr} />}
      />

      <h2 className="gap">Recent M-Pesa payments</h2>
      <DataTable
        rows={recent}
        empty="No M-Pesa payments received yet."
        cols={[
          ["Date", (p) => p.paid_on || p.created_at.slice(0, 10)],
          ["M-Pesa code", (p) => p.trans_id],
          ["Amount", (p) => money(p.amount)],
          ["Account", (p) => p.account_ref || "–"],
          ["Lease", (p) => (p.lease_id ? leaseName(d, find(d, "leases", p.lease_id)) : "–")],
          ["Status", (p) => (p.status === "unmatched" ? <span className="warn">{STATUS[p.status]}</span> : STATUS[p.status])],
        ]}
      />

      <h2 className="gap">Payment requests sent to tenants</h2>
      <DataTable
        rows={[...d.payment_requests].sort((x, y) => y.created_at.localeCompare(x.created_at)).slice(0, 30)}
        empty="No payment requests yet. Send one from the Reminders page."
        cols={[
          ["Sent", (r) => r.created_at.slice(0, 16).replace("T", " ")],
          ["Lease", (r) => leaseName(d, find(d, "leases", r.lease_id))],
          ["Amount", (r) => money(r.amount)],
          ["Status", (r) => ({ created: "Starting", sent: "Waiting for the tenant", paid: "Paid", failed: <span className="warn">Failed</span> }[r.status])],
          ["Detail", (r) => r.error || "–"],
        ]}
      />
    </>
  );
}