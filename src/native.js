import { closePopups, notify } from "./popups";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

export const isNative = Capacitor.isNativePlatform();

// Android WebViews can't download blobs: save the file, then open the share sheet
export async function shareFile(filename, text) {
  try {
    const { uri } = await Filesystem.writeFile({ path: filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: filename, files: [uri] });
  } catch (e) {
    if (!/cancel/i.test(e?.message || "")) notify(`Could not export: ${e?.message || e}`);
  }
}

if (isNative) {
  // window.print() does nothing in a WebView, so call Android's print service
  const Print = registerPlugin("Print");
  window.print = () => Print.print();

  // Back button: close a popup or menu, else go to the dashboard, else leave the app
  App.addListener("backButton", () => {
    if (document.querySelector("dialog.popup")) return closePopups();
    if (document.querySelector('[role="dialog"], .modal')) return window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    const scrim = document.querySelector(".scrim");
    if (scrim) return scrim.click();
    const home = document.querySelector("nav .navitem");
    if (home && !home.classList.contains("on")) return home.click();
    App.minimizeApp();
  });
}
