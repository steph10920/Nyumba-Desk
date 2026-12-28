import { supabase } from "../supabase";
import ThemeSwitch from "../components/ThemeSwitch";
import { FingerprintSwitch } from "../components/Fingerprint";
import ChangeEmail from "../components/ChangeEmail";
import { isPhoneLogin } from "../phone";
import Credit from "../components/Credit";
import { Avatar } from "../components/ui";

export default function Profile({ name, role, userId, email, groups, go, Icon }) {
  const isPhone = isPhoneLogin(email);
  const signOut = () => {
    sessionStorage.setItem("manualSignOut", "1"); // so the fingerprint prompt does not pop straight back up
    supabase.auth.signOut();
  };
  return (
    <div className="profile">
      <div className="card who"><Avatar name={name} /><div><b>{name}</b><small>{role}</small></div></div>
      {groups.map(([title, items]) => (
        <section key={title} className="card">
          <h3>{title}</h3>
          {items.map(([key, label]) => (
            <button key={key} type="button" className="rowlink" onClick={() => go(key)}><Icon name={key} /><span>{label}</span>›</button>
          ))}
        </section>
      ))}
      {!isPhone && <ChangeEmail />}
      <section className="card prefs">
        <h3>Preferences</h3>
        <ThemeSwitch />
        <FingerprintSwitch userId={userId} />
      </section>
      <button type="button" className="btn signout" onClick={signOut}>Sign out</button>
      <Credit />
    </div>
  );
}
