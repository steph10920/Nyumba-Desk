import { DeleteButton } from "../components/ui";
import { useState } from "react";
import { supabase } from "../supabase";
import PhoneStaff from "../components/PhoneStaff";
import { showLogin } from "../phone";
import AddForm from "../components/AddForm";
import DataTable from "../components/DataTable";
import { ROLES, roleLabel } from "../permissions";

export default function Users({ d, reload, me }) {
  const [err, setErr] = useState("");
  const pending = d.invites.filter((i) => !i.accepted_at);
  const team = [...d.profiles].sort((a, b) => a.created_at.localeCompare(b.created_at));

  const update = async (id, patch) => {
    const { error } = await supabase.from("profiles").update(patch).eq("id", id);
    if (error) setErr(error.message); else { setErr(""); reload(); }
  };

  return (
    <>
      <h2>Users and access</h2>
      <p className="sub">Add a person with an access level. They then create their own account using the same email address, and land in your workspace with that access.</p>

      <AddForm table="invites" button="Add user" onDone={reload}
        transform={(r) => ({ ...r, email: r.email.trim().toLowerCase() })}
        fields={[["email", "Email address", "email", [], true], ["full_name", "Full name"], ["role", "Access level", "select", ROLES, true]]} />
      <PhoneStaff reload={reload} />
      {err && <p className="err">{err}</p>}

      <h2 className="gap">Access levels</h2>
      <ul className="roles">{ROLES.map((r) => <li key={r.value}><b>{r.label}.</b> {r.desc}</li>)}</ul>

      <h2 className="gap">Team</h2>
      <DataTable
        rows={team}
        cols={[
          ["Name", (p) => p.full_name || "–"],
          ["Email or phone", (p) => showLogin(p.email)],
          ["Access level", (p) => p.id === me.id ? roleLabel(p.role) : (
            <select value={p.role} onChange={(e) => update(p.id, { role: e.target.value })}>
              {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            </select>
          )],
          ["Status", (p) => (p.active ? "Active" : <span className="warn">Deactivated</span>)],
        ]}
        actions={(p) => p.id === me.id ? <span className="muted">You</span> : (
          <button className="link act" onClick={() => update(p.id, { active: !p.active })}>{p.active ? "Deactivate" : "Reactivate"}</button>
        )}
      />

      <h2 className="gap">Waiting to sign up</h2>
      <DataTable
        rows={pending}
        empty="No one is waiting. People you add appear here until they create their account."
        cols={[["Email", (i) => i.email], ["Name", (i) => i.full_name || "–"], ["Access level", (i) => roleLabel(i.role)]]}
        actions={(i) => <DeleteButton table="invites" id={i.id} onDone={reload} onError={setErr} warn="Cancel this invitation?" />}
      />
    </>
  );
}