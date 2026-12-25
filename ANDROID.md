# Android app

## Get an APK without installing anything
1. Put this folder in a **private** GitHub repository (the folder's contents at the top level, including `.github` and `.env`).
2. Open **Actions → Build Android APK** and wait for the green tick.
3. Download `rental-app-apk`, unzip it, and open `app-debug.apk` on your phone (allow "install unknown apps").

## Or build on your computer (needs Android Studio and Node 22+)
    npm install
    npm run build
    npx cap sync android
    npx cap open android     # then press Run

After changing the web code, repeat `npm run build` and `npx cap sync android`.

This is a test (debug) build. The Play Store needs a signed release bundle (.aab).
A debug APK built on a different machine may require uninstalling the old one first.
