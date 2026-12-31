// In the Android app: asks the website whether a newer version is out, and offers to download it
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { ask } from "./popups";

let asked = false;
async function check() {
  const site = import.meta.env.VITE_SITE_URL;
  if (asked || !site) return;
  try {
    const res = await fetch(`${site.replace(/\/$/, "")}/version.json?t=${Date.now()}`, { cache: "no-store" });
    const latest = await res.json();
    if (Number(latest.versionCode) <= Number((await App.getInfo()).build)) return;
    asked = true; // once per time the app is opened
    if (await ask(latest.notes || "A newer version of Nyumba Desk is ready.", { title: "Update available", ok: "Download" })) window.open(latest.url, "_blank");
  } catch {
    // offline, or no version file yet: try again next time
  }
}

if (Capacitor.isNativePlatform()) {
  check();
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && check());
}
