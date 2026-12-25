import NewAgreement from "./components/Agreement";
import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { useData } from "./hooks/useData";
import { PermProvider, pagesFor, roleLabel } from "./permissions";
import Login from "./pages/Login";
import Brand from "./components/Brand";
import Dashboard from "./pages/Dashboard";
import Properties from "./pages/Properties";
import PropertyDetail from "./pages/PropertyDetail";
import Tenants from "./pages/Tenants";

import Bills from "./pages/Bills";
import Payments from "./pages/Payments";
import Reminders from "./pages/Reminders";
import Reports from "./pages/Reports";
import Mpesa from "./pages/Mpesa";
import ImportStatement from "./pages/ImportStatement";
import Maintenance from "./pages/Maintenance";
import Messages from "./pages/Messages";
import Users from "./pages/Users";
import Settings from "./pages/Settings";

const GROUPS = [
  ["Overview", [["dashboard", "Dashboard"]]],
  ["Portfolio", [["properties", "Properties"], ["tenants", "Tenants"]]],
  ["Finance", [["bills", "Water bills"], ["payments", "Payments"], ["reminders", "Reminders"], ["mpesa", "M-Pesa"], ["import", "Import payments"], ["reports", "Reports"]]],
  ["Operations", [["maintenance", "Maintenance"], ["messages", "Messages"]]],
  ["Admin", [["users", "Users & access"], ["settings", "Settings"]]],
];

// Simple line icons for the menu
const ICONS = {
  dashboard: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /></>,
  properties: <><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M9 22V12h6v10" /></>,
  tenants: <><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
  leases: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M16 13H8" /><path d="M16 17H8" /></>,
  bills: <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />,
  payments: <><rect x="1" y="4" width="22" height="16" rx="2" /><path d="M1 10h22" /></>,
  reminders: <><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" /></>,
  mpesa: <><rect x="5" y="2" width="14" height="20" rx="2" /><path d="M12 18h.01" /></>,
  import: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="M17 8l-5-5-5 5" /><path d="M12 3v12" /></>,
  reports: <><path d="M18 20V10" /><path d="M12 20V4" /><path d="M6 20v-6" /></>,
  maintenance: <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z" />,
  messages: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  users: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />,
  settings: <><path d="M4 21v-7" /><path d="M4 10V3" /><path d="M12 21v-9" /><path d="M12 8V3" /><path d="M20 21v-5" /><path d="M20 12V3" /><path d="M1 14h6" /><path d="M9 8h6" /><path d="M17 16h6" /></>,
  logout: <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></>,
  menu: <><path d="M3 6h18" /><path d="M3 12h18" /><path d="M3 18h18" /></>,
};
const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONS[name]}</svg>
);

const initials = (name = "") => name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
const hue = (name = "") => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

const Blocked = ({ title, text }) => (
  <div className="auth">
    <h1>{title}</h1>
    <p>{text}</p>
    <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
  </div>
);

export default function App() {
  const [session, setSession] = useState(undefined);
  const [page, setPage] = useState(() => sessionStorage.getItem("page") || "dashboard");
  const [propertyId, setPropertyId] = useState(() => sessionStorage.getItem("propertyId"));

  // Remember the open page so a reload stays on it
  useEffect(() => {
    sessionStorage.setItem("page", page);
    if (propertyId) sessionStorage.setItem("propertyId", propertyId);
  }, [page, propertyId]);
  const [menuOpen, setMenuOpen] = useState(false);
  const { d, reload } = useData(!!session);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (session === undefined) return null;
  if (!session) return <Login />;
  if (!d) return <p className="empty">Loading…</p>;

  const me = d.profiles.find((p) => p.id === session.user.id);
  if (!me) return <Blocked title="Account not set up" text="Your account has no access level yet. Ask your administrator, or make sure the access SQL has been run in Supabase." />;
  if (!me.active) return <Blocked title="Account deactivated" text="Your administrator has turned off your access. Contact them if this is a mistake." />;

  // Admins can open every page in the menu; other roles follow permissions.jsx
  const everyPage = GROUPS.flatMap(([, items]) => items.map(([k]) => k));
  const allowed = me.role === "admin" ? everyPage : pagesFor(me.role);
  const current = page === "property" ? (allowed.includes("properties") ? "property" : allowed[0]) : allowed.includes(page) ? page : allowed[0];
  const openProperty = (id) => { setPropertyId(id); setPage("property"); };
  const go = (k) => { setPage(k); setMenuOpen(false); };
  const pageTitle = GROUPS.flatMap(([, items]) => items).find(([k]) => k === (current === "property" ? "properties" : current))?.[1] || "";
  const displayName = me.full_name || me.email || "";

  const props = { d, reload };
  const views = {
    dashboard: <Dashboard {...props} openProperty={openProperty} go={setPage} />,
    properties: <Properties {...props} openProperty={openProperty} />,
    property: <PropertyDetail {...props} id={propertyId} back={() => setPage("properties")} />,
    tenants: <Tenants {...props} />,
    leases: <Tenants {...props} />,
    bills: <Bills {...props} />,
    payments: <Payments {...props} />,
    reminders: <Reminders {...props} />,
    reports: <Reports {...props} />,
    mpesa: <Mpesa {...props} me={me} />,
    import: <ImportStatement {...props} />,
    maintenance: <Maintenance {...props} />,
    messages: <Messages {...props} />,
    users: <Users {...props} me={me} />,
    settings: <Settings {...props} me={me} />,
  };

  return (
    <PermProvider role={me.role}>
      <div className={`shell${menuOpen ? " menu-open" : ""}`}>
        <header className="topbar">
          <button className="iconbtn" aria-label="Open menu" onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
          <span>{pageTitle}</span>
        </header>
        {menuOpen && <div className="scrim" onClick={() => setMenuOpen(false)} />}

        <nav aria-label="Main menu">
          <Brand />
          {GROUPS.map(([group, items]) => {
            const shown = items.filter(([k]) => allowed.includes(k));
            return shown.length === 0 ? null : (
              <div key={group} className="navgroup">
                <span className="navlabel">{group}</span>
                {shown.map(([k, l]) => {
                  const on = current === k || (k === "properties" && current === "property");
                  return (
                    <button key={k} className={`navitem${on ? " on" : ""}`} aria-current={on ? "page" : undefined} onClick={() => go(k)}>
                      <Icon name={k} />{l}
                    </button>
                  );
                })}
              </div>
            );
          })}
          <div className="me">
            <span className="avatar" style={{ "--h": hue(displayName) }}>{initials(displayName)}</span>
            <div className="who2"><b>{displayName}</b><span>{roleLabel(me.role)}</span></div>
            <button className="iconbtn" title="Sign out" aria-label="Sign out" onClick={() => supabase.auth.signOut()}><Icon name="logout" /></button>
          </div>
        </nav>

        <div className="tabbar" role="navigation" aria-label="Quick menu">
          {[["dashboard", "Home"], ["properties", "Properties"], ["tenants", "Tenants"], ["payments", "Payments"]]
            .filter(([k]) => allowed.includes(k)).map(([k, l]) => {
              const on = current === k || (k === "properties" && current === "property");
              return (
                <button key={k} className={on ? "on" : ""} aria-current={on ? "page" : undefined} onClick={() => go(k)}>
                  <Icon name={k} />{l}
                </button>
              );
            })}
          <button onClick={() => setMenuOpen(true)}><Icon name="menu" />More</button>
        </div>

        <main>
          {me.role === "admin" && d.workspace_settings.length === 0 && current !== "settings" && (
            <div className="banner gain">
              <b>Finish setting up your account</b>
              <span>Add your company details and WhatsApp connection so tenants receive their account messages automatically.</span>
              <button className="link act" onClick={() => setPage("settings")}>Open settings</button>
            </div>
          )}
          {views[current]}
          <NewAgreement d={d} />
        </main>
      </div>
    </PermProvider>
  );
}