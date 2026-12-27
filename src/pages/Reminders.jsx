import { ask } from "../popups";
import { useState } from "react";
import DataTable from "../components/DataTable";
import { requestPayment } from "../messaging";
import { activeLeases, find, money, rentPosition, thisMonth, unitName, waNumber } from "../utils";

const DEFAULTS = {
  due: "Hello {name}, this is a friendly reminder from {company} that your rent for {unit} is due. Amount to pay: KES {amount}. {payment}. Questions? Call {contact}. Thank you.",
  overdue: "Hello {name}, our records show an overdue balance of KES {amount} on {unit} with {company}. Please pay as soon as possible. {payment}. If you have already paid, please ignore this message or call {contact}. Thank you.",
};
DEFAULTS.partial = "Hello {name}, thank you for your payment of KES {paid} this month. A balance of KES {amount} remains on {unit} with {company}. Kindly clear it as soon as you can. {payment}. Questions? Call {contact}. Thank you.";
const KEY = "reminder-templates";
const load = () => {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return DEFAULTS; }
};
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? `{${k}}`);

const initials = (name = "") => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
const hue = (name = "") => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

// Same order the message wording uses: part-paid first, then owing from earlier months, then due this month
const statusOf = (r) => (r.paidMonth > 0 ? "partial" : r.bf > 0 ? "overdue" : "due");
const STATUS = {
  overdue: ["bad", "Overdue"],
  partial: ["ok", "Partly paid"],
  due: ["muted", "Due this month"],
};

export default function Reminders({ d, reload }) {
  const [tpl, setTpl] = useState(load);
  const [opened, setOpened] = useState(new Set());
  const [note, setNote] = useState(null);
  const [filter, setFilter] = useState("all");
  const cfg = d.workspace_settings[0] || {};

  const saveTpl = (next) => {
    setTpl(next);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable, keep in memory */ }
  };

  const month = thisMonth();
  const paidThisMonth = (l) => d.payments.filter((p) => p.lease_id === l.id && p.paid_on.startsWith(month)).reduce((s, p) => s + Number(p.amount), 0);

  const rows = activeLeases(d)
    .map((l) => ({ ...l, ...rentPosition(l, d), paidMonth: paidThisMonth(l) }))
    .filter((r) => r.balance > 0)
    .sort((a, b) => b.balance - a.balance);

  const payInfo = (r) => {
    const unit = find(d, "units", r.unit_id);
    const text = cfg.payment_instructions || "";
    if (text.includes("{code}")) return text.replace(/\{code\}/g, unit?.pay_code || "");
    return cfg.paybill_number && unit?.pay_code
      ? `Pay via M-Pesa Paybill ${cfg.paybill_number}, account number ${unit.pay_code}`
      : text || "Please contact us for payment details";
  };
  const messageFor = (r) => {
    const tenant = find(d, "tenants", r.tenant_id);
    return fill(r.paidMonth > 0 ? tpl.partial : r.bf > 0 ? tpl.overdue : tpl.due, {
      name: tenant?.name || "", unit: unitName(d, find(d, "units", r.unit_id)), amount: Math.round(r.balance).toLocaleString(), paid: Math.round(r.paidMonth).toLocaleString(),
      company: cfg.company_name || "Nyumba Hub", contact: cfg.contact_phone || "our office",
      payment: payInfo(r),
    });
  };
  const numberFor = (r) => waNumber(find(d, "tenants", r.tenant_id)?.phone);

  const open = (r) => {
    window.open(`https://wa.me/${numberFor(r)}?text=${encodeURIComponent(messageFor(r))}`, "_blank", "noopener");
    setOpened(new Set(opened).add(r.id));
  };
  const request = async (r) => {
    const name = find(d, "tenants", r.tenant_id)?.name || "the tenant";
    const asked = await ask(`Amount to request from ${name} (KES)`, { title: "Request payment", ok: "Send request", value: String(Math.ceil(r.balance)) });
    if (!asked) return;
    setNote({ ok: true, text: "Sending the payment request…" });
    const res = await requestPayment(r.id, Number(asked));
    setNote(res.ok
      ? { ok: true, text: `Payment request sent to ${name}. They get a prompt on their phone, and the payment is recorded automatically once they approve it.` }
      : { ok: false, text: `Could not send: ${res.error}` });
    reload();
  };

  const next = rows.find((r) => numberFor(r) && !opened.has(r.id));
  const reachable = rows.filter(numberFor).length;
  const openedCount = rows.filter((r) => opened.has(r.id)).length;
  const totalOwed = rows.reduce((t, r) => t + r.balance, 0);
  const count = (s) => rows.filter((r) => statusOf(r) === s).length;
  const shown = filter === "all" ? rows : rows.filter((r) => statusOf(r) === filter);

  return (
    <>
      <div className="pagehead">
        <div>
          <h2>Rent reminders</h2>
          <p>Each button opens WhatsApp with the tenant's message already written. You just press send. It's free and uses your own WhatsApp.</p>
        </div>
        <button className="btn" onClick={() => next && open(next)} disabled={!next}>
          {next ? `Open next (${reachable - openedCount} left)` : "All opened"}
        </button>
      </div>

      <div className="kpis">
        <div className="kpi">
          <span>Tenants owing</span>
          <b>{rows.length}</b>
          <small>{count("overdue")} overdue · {count("partial")} part-paid · {count("due")} due</small>
        </div>
        <div className="kpi">
          <span>Total owed</span>
          <b className={totalOwed ? "neg" : ""}>{money(totalOwed)}</b>
          <small>Across the tenants listed below</small>
        </div>
        <div className="kpi">
          <span>Chats opened</span>
          <b>{openedCount} of {reachable}</b>
          <div className="meter"><i style={{ width: `${reachable ? (openedCount / reachable) * 100 : 0}%` }} /></div>
          <small>{rows.length - reachable > 0 ? `${rows.length - reachable} without a valid phone number` : "Everyone has a valid number"}</small>
        </div>
      </div>

      {note && (
        <div className={`banner ${note.ok ? "gain" : "loss"}`}>
          <span>{note.text}</span>
        </div>
      )}

      <div className="toolbar">
        <div className="seg" role="group" aria-label="Filter by status">
          <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>All<span className="n">{rows.length}</span></button>
          <button className={filter === "overdue" ? "on" : ""} onClick={() => setFilter("overdue")}>Overdue<span className="n">{count("overdue")}</span></button>
          <button className={filter === "partial" ? "on" : ""} onClick={() => setFilter("partial")}>Part-paid<span className="n">{count("partial")}</span></button>
          <button className={filter === "due" ? "on" : ""} onClick={() => setFilter("due")}>Due<span className="n">{count("due")}</span></button>
        </div>
      </div>

      <DataTable
        rows={shown}
        empty={rows.length ? "No tenants in this group." : "No one owes anything right now. Nothing to remind."}
        search={(r) => `${find(d, "tenants", r.tenant_id)?.name || ""} ${unitName(d, find(d, "units", r.unit_id))} ${find(d, "tenants", r.tenant_id)?.phone || ""}`}
        cols={[
          ["Tenant", (r) => {
            const name = find(d, "tenants", r.tenant_id)?.name || "Unknown";
            return (
              <div className="who">
                <span className="avatar" style={{ "--h": hue(name) }}>{initials(name)}</span>
                <div><b>{name}</b><small>{unitName(d, find(d, "units", r.unit_id))}</small></div>
              </div>
            );
          }],
          ["Owes", (r) => <b className="warn">{money(r.balance)}</b>],
          ["Paid this month", (r) => (r.paidMonth > 0 ? money(r.paidMonth) : <span className="muted">–</span>)],
          ["Status", (r) => { const [cls, label] = STATUS[statusOf(r)]; return <span className={`badge ${cls}`}>{label}</span>; }],
          ["Phone", (r) => find(d, "tenants", r.tenant_id)?.phone || <span className="muted">–</span>],
          ["Reminder", (r) => (numberFor(r)
            ? <span className={`badge ${opened.has(r.id) ? "ok" : "muted"}`}>{opened.has(r.id) ? "Opened" : "Not sent"}</span>
            : <span className="muted">No valid number</span>)],
        ]}
        actions={(r) => numberFor(r) ? (
          <>
            <button className="btn small" onClick={() => open(r)}>{opened.has(r.id) ? "Open again" : "Remind on WhatsApp"}</button>{" "}
            {cfg.intasend_connected && <button className="link act" onClick={() => request(r)}>Request M-Pesa payment</button>}
          </>
        ) : <span className="muted">Add a phone number</span>}
      />

      <details className="guide gap">
        <summary>Edit the message wording</summary>
        <p className="sub">You can use: {"{name}"}, {"{unit}"}, {"{amount}"}, {"{paid}"}, {"{company}"}, {"{contact}"} and {"{payment}"}. Tenants who have paid part of what they owe this month get the third message, tenants who owe from earlier months get the second, and everyone else gets the first. Your wording is saved in this browser.</p>
        <label className="tpl">Friendly reminder
          <textarea rows={3} value={tpl.due} onChange={(e) => saveTpl({ ...tpl, due: e.target.value })} />
        </label>
        <label className="tpl">Overdue notice
          <textarea rows={4} value={tpl.overdue} onChange={(e) => saveTpl({ ...tpl, overdue: e.target.value })} />
        </label>
        <label className="tpl">Partial payment (thanks for paying, balance remains)
          <textarea rows={4} value={tpl.partial} onChange={(e) => saveTpl({ ...tpl, partial: e.target.value })} />
        </label>
        <button className="link act" onClick={() => saveTpl(DEFAULTS)}>Reset to the default wording</button>
      </details>
    </>
  );
}