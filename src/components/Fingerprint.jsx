import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { BiometricAuth } from "@aparajita/capacitor-biometric-auth";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import { showLogin } from "../phone";
import { supabase } from "../supabase";
import { ask } from "../popups";

const native = Capacitor.isNativePlatform();
// True when this person turned fingerprint sign-in on, on this phone
export const usesFingerprint = (userId) => native && localStorage.getItem("fingerprint") === userId;

export async function confirmIdentity() {
  try {
    await BiometricAuth.authenticate({ reason: "Sign in to Nyumba Desk", androidTitle: "Nyumba Desk", cancelTitle: "Cancel", allowDeviceCredential: true });
    return true;
  } catch {
    return false;
  }
}

export const canUseFingerprint = async () => native && (await BiometricAuth.checkBiometry()).isAvailable;
// The sign-in details are kept encrypted by the Android Keystore
export const savedLogin = async () => (native ? SecureStorage.get("login").catch(() => null) : null);
export const saveLogin = (login) => SecureStorage.set("login", login);
export const forgetLogin = () => SecureStorage.remove("login").catch(() => {});

export function LockScreen({ onUnlock, onPassword }) {
  const unlock = async () => { if (await confirmIdentity()) onUnlock(); };
  useEffect(() => { unlock(); }, []); // ask as soon as the screen opens
  return (
    <div className="lock">
      <img className="logo" src="./logo.png" alt="Nyumba Desk" />
      <button className="btn" onClick={unlock}>Unlock with fingerprint</button>
      <button className="link" onClick={onPassword}>Use password instead</button>
    </div>
  );
}

export function FingerprintSwitch({ userId }) {
  const [on, setOn] = useState(false);
  const [msg, setMsg] = useState("");
  // "On" only when there is a saved login, so it also works after signing out
  useEffect(() => { savedLogin().then((login) => setOn(!!login && usesFingerprint(userId))); }, [userId]);
  if (!native) return null;

  const turnOn = async () => {
    if (!(await canUseFingerprint())) return setMsg("Add a fingerprint in your phone's settings first.");
    const email = (await supabase.auth.getSession()).data.session?.user.email;
    const password = await ask(`Enter the password for ${showLogin(email)} once, so your fingerprint can sign you in.`, { title: "Fingerprint sign-in", ok: "Turn on", value: "", secret: true });
    if (!password || !(await confirmIdentity())) return;
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return setMsg(/invalid login/i.test(error.message) ? "That password is not correct." : error.message);
    await saveLogin({ email, password });
    localStorage.setItem("fingerprint", userId);
    setOn(true);
  };
  const turnOff = async () => {
    if (!(await confirmIdentity())) return;
    localStorage.removeItem("fingerprint");
    await forgetLogin();
    setOn(false);
  };
  return (
    <div className="themes">
      <button type="button" aria-pressed={on} onClick={() => { setMsg(""); (on ? turnOff() : turnOn()).catch((e) => setMsg(e.message)); }}>Fingerprint sign-in: {on ? "On" : "Off"}</button>
      {msg && <small role="status">{msg}</small>}
    </div>
  );
}
