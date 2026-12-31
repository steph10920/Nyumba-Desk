import { closePopups } from "./popups";
import NewAgreement from "./components/Agreement";
import { useEffect, useState, useLayoutEffect } from "react";
import { supabase } from "./supabase";
import { useData } from "./hooks/useData";
import { PermProvider, pagesFor, roleLabel } from "./permissions";
import Login from "./pages/Login";
import NewPassword from "./components/NewPassword";
import Expenses from "./pages/Expenses";
import Activity from "./pages/Activity";
import { LockScreen, usesFingerprint } from "./components/Fingerprint";
import Profile from "./pages/Profile";
import Invoices from "./pages/Invoices";
import Deposits from "./pages/Deposits";
import Loader from "./components/Loader";
import Agreements from "./pages/Agreements";
import LateAlert from "./components/LateAlert";
import InvoiceAlert from "./components/InvoiceAlert";
import Summary from "./pages/Summary";
import { viewData } from "./view";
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

// Signed out after this long without a tap, key press or scroll
const IDLE_MINUTES = 5;
// Read before Supabase clears the address of a password reset link
const RESET_LINK = window.location.hash.includes("type=recovery");

// The everyday pages stay in the menu; everything else is under Profile
const MAIN = [["dashboard", "Home"], ["properties", "Properties"], ["tenants", "Tenants"], ["bills", "Water"], ["payments", "Payments"], ["profile", "Profile"]];
// Opened from buttons on the Payments page instead of from Profile
const PAY_PAGES = ["invoices", "reminders", "mpesa", "import", "deposits"];
const toTop = () => {
  window.scrollTo({ top: 0, behavior: "instant" });
  document.querySelector("main")?.scrollTo({ top: 0, behavior: "instant" });
};

const GROUPS = [
  ["Overview", [["dashboard", "Dashboard"]]],
  ["Portfolio", [["properties", "Properties"], ["tenants", "Tenants"]]],
  ["Finance", [["bills", "Water bills"], ["payments", "Payments"], ["reminders", "Reminders"], ["mpesa", "M-Pesa"], ["import", "Import payments"], ["reports", "Reports"], ["agreements", "Agreements"], ["invoices", "Invoices"], ["summary", "Monthly summary"], ["deposits", "Deposits"], ["expenses", "Expenses & owners"], ["activity", "Activity log"]]],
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
  profile: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-6 8-6s8 2 8 6" />,
  deposits: <path d="M4 7h16v12H4zM4 7l2-3h12l2 3M12 11v4" />,
  agreements: <path d="M6 3h9l4 4v14H6zM15 3v4h4M9 17c2-4 3 2 6-2" />,
  summary: <path d="M4 20V10M10 20V4M16 20v-7M3 20h18" />,
  invoices: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />,
  expenses: <path d="M4 6h16v12H4zM4 10h16M8 15h4" />,
  activity: <path d="M3 12h4l3-8 4 16 3-8h4" />,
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
  const [notice, setNotice] = useState("");
  // The property being managed; "" means all of them
  const [only, setOnly] = useState(() => sessionStorage.getItem("only") || "");
  // With fingerprint sign-in on, the app starts locked
  const [locked, setLocked] = useState(() => !!localStorage.getItem("fingerprint"));
  const [recovering, setRecovering] = useState(RESET_LINK);
  const { d, reload } = useData(!!session);
  const signedIn = !!session;

  // Fetch fresh data when the person comes back to the app
  useEffect(() => {
    if (!signedIn) return;
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine || Date.now() - last < 60000) return;
      last = Date.now();
      reload();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => { document.removeEventListener("visibilitychange", refresh); window.removeEventListener("online", refresh); };
  }, [signedIn, reload]);

  // Every page opens at the top
  useLayoutEffect(toTop, [page, propertyId]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((event, s) => {
      // Forget where this person was, so the next sign in starts on the dashboard
      if (event === "SIGNED_OUT" || (event === "INITIAL_SESSION" && !s)) setLocked(false);
      if (event === "PASSWORD_RECOVERY") setRecovering(true);
      if (event === "SIGNED_OUT") {
        closePopups();
        setRecovering(false);
        ["page", "propertyId", "tenantProperty", "lastActive", "only"].forEach((k) => (k === "lastActive" ? localStorage : sessionStorage).removeItem(k));
        setPage("dashboard");
        setOnly("");
        setPropertyId(null);
        setMenuOpen(false);
        window.scrollTo(0, 0);
      } else if (s) setNotice("");
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!signedIn || (locked && usesFingerprint(session.user.id))) return;
    let done = false;
    const stamp = () => localStorage.setItem("lastActive", Date.now());
    // Returns true once the idle limit has passed. Checked before new activity is recorded.
    const check = () => {
      const last = Number(localStorage.getItem("lastActive"));
      if (done || !last || Date.now() - last < IDLE_MINUTES * 60000) return done;
      done = true;
      // Fingerprint users are locked rather than signed out
      if (usesFingerprint(session.user.id)) {
        localStorage.removeItem("lastActive");
        ["page", "propertyId", "tenantProperty"].forEach((k) => sessionStorage.removeItem(k));
        setPage("dashboard");
        setPropertyId(null);
        setMenuOpen(false);
        closePopups();
        setLocked(true);
      } else {
        setNotice(`You were signed out after ${IDLE_MINUTES} minutes of inactivity.`);
        supabase.auth.signOut({ scope: "local" });
      }
      return true;
    };
    const touch = () => { if (!check()) stamp(); };
    if (!check() && !localStorage.getItem("lastActive")) stamp();
    const events = ["pointerdown", "keydown", "input", "scroll"];
    events.forEach((n) => window.addEventListener(n, touch, true));
    document.addEventListener("visibilitychange", check);
    const timer = setInterval(check, 10000);
    return () => {
      events.forEach((n) => window.removeEventListener(n, touch, true));
      document.removeEventListener("visibilitychange", check);
      clearInterval(timer);
    };
  }, [signedIn, locked]);

  if (session === undefined) return null;
  if (!session) return <Login notice={notice} />;
  if (locked && usesFingerprint(session.user.id))
    return <LockScreen onUnlock={() => setLocked(false)} onPassword={() => supabase.auth.signOut({ scope: "local" })} />;
  if (recovering) return <NewPassword done={() => setRecovering(false)} />;
  if (!d) return <Loader />;

  const me = d.profiles.find((p) => p.id === session.user.id);
  if (!me) return <Blocked title="Account not set up" text="Your account has no access level yet. Ask your administrator, or make sure the access SQL has been run in Supabase." />;
  if (!me.active) return <Blocked title="Account deactivated" text="Your administrator has turned off your access. Contact them if this is a mistake." />;

  // Admins can open every page in the menu; other roles follow permissions.jsx
  const everyPage = GROUPS.flatMap(([, items]) => items.map(([k]) => k));
  const allowed = me.role === "admin" ? everyPage : pagesFor(me.role);
  const current = page === "profile" ? "profile" : page === "property" ? (allowed.includes("properties") ? "property" : allowed[0]) : allowed.includes(page) ? page : allowed[0];
  const openProperty = (id) => { setPropertyId(id); setPage("property"); };
  const go = (k) => { setPage(k); setMenuOpen(false); toTop(); }; // also when the open page is tapped again
  const pageTitle = current === "profile" ? "Profile" : GROUPS.flatMap(([, items]) => items).find(([k]) => k === (current === "property" ? "properties" : current))?.[1] || "";
  const displayName = me.full_name || me.email || "";
  // Remembered for the greeting on the sign-in screen
  localStorage.setItem("userName", (me.full_name || "").split(" ")[0]);

  // Team, settings and the log are not tied to one property
  const filterable = !["users", "settings", "activity", "profile", "property"].includes(current);
  const props = { d: viewData(d, filterable ? only : ""), reload };
  const chooseProperty = (id) => { sessionStorage.setItem("only", id); setOnly(id); };
  const underPayments = allowed.includes("payments") ? PAY_PAGES.filter((k) => allowed.includes(k)) : [];
  const inMain = MAIN.some(([k]) => k === current) || current === "property" || underPayments.includes(current);
  const isOn = (k) => current === k || (k === "properties" && current === "property") || (k === "payments" && underPayments.includes(current)) || (k === "profile" && !inMain);
  const menu = MAIN.filter(([k]) => k === "profile" || allowed.includes(k));
  const more = GROUPS.map(([title, items]) => [title, items.filter(([k]) => allowed.includes(k) && !MAIN.some(([m]) => m === k) && !underPayments.includes(k))]).filter(([, items]) => items.length);
  const views = {
    profile: <Profile name={displayName} role={roleLabel(me.role)} userId={session.user.id} email={session.user.email} groups={more} go={go} Icon={Icon} />,
    agreements: <Agreements {...props} />,
    invoices: <Invoices {...props} />,
    summary: <Summary {...props} />,
    deposits: <Deposits {...props} />,
    expenses: <Expenses {...props} />,
    activity: <Activity {...props} />,
    dashboard: <><InvoiceAlert d={props.d} go={setPage} /><LateAlert d={props.d} go={setPage} /><Dashboard {...props} openProperty={openProperty} go={setPage} /></>,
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
        <header className="topbar"><span>{pageTitle}</span></header>

        <nav aria-label="Main menu">
          <Brand />
          {menu.map(([k, l]) => (
            <button key={k} className={`navitem${isOn(k) ? " on" : ""}`} aria-current={isOn(k) ? "page" : undefined} onClick={() => go(k)}>
              <Icon name={k} />{l}
            </button>
          ))}
        </nav>

        <div className="tabbar" role="navigation" aria-label="Quick menu">
          {menu.map(([k, l]) => (
            <button key={k} className={isOn(k) ? "on" : ""} aria-current={isOn(k) ? "page" : undefined} onClick={() => go(k)}>
              <Icon name={k} />{l}
            </button>
          ))}
        </div>

        <main>
          {filterable && d.properties.length > 1 && (
            <div className="propbar">
              <label>Property
                <select value={only} onChange={(e) => chooseProperty(e.target.value)} aria-label="Property">
                  <option value="">All properties</option>
                  {viewData(d, "").properties.map((p) => <option key={p.id} value={String(p.id)}>{p.name}</option>)}
                </select>
              </label>
            </div>
          )}
          {me.role === "admin" && d.workspace_settings.length === 0 && current !== "settings" && (
            <div className="banner gain">
              <b>Finish setting up your account</b>
              <span>Add your company details and WhatsApp connection so tenants receive their account messages automatically.</span>
              <button className="link act" onClick={() => setPage("settings")}>Open settings</button>
            </div>
          )}
          {underPayments.length > 0 && (current === "payments" || underPayments.includes(current)) && (
            <div className="seg paytabs">
              {["payments", ...underPayments].map((k) => (
                <button key={k} aria-pressed={current === k} onClick={() => go(k)}>{GROUPS.flatMap(([, items]) => items).find(([g]) => g === k)[1]}</button>
              ))}
            </div>
          )}
          {views[current]}
          <NewAgreement d={d} />
        </main>
      </div>
    </PermProvider>
  );
}