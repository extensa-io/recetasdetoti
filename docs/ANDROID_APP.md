# Android App (TWA)

Las Recetas de Toti ships as an Android app by wrapping the deployed PWA in a
**Trusted Web Activity (TWA)** — a full-screen Chrome container, not an embedded
WebView. This matters for two reasons specific to this app:

- **Google OAuth works.** Google blocks OAuth inside embedded WebViews. A TWA uses
  real Chrome, so NextAuth's Google sign-in behaves exactly as it does in the browser.
- **Native camera works.** The recipe-image file input (`accept="image/*"`) opens the
  Android camera/gallery picker directly — no native plugin required.

The TWA opens the deployed web app, so ordinary web feature/content updates are
served after deploying the site. Changes to the Android wrapper configuration, package
identity, signing key, or installed wrapper assets require a rebuild/release.

## What's in the repo (PWA layer)

- `src/app/manifest.ts` — web app manifest served at `/manifest.webmanifest`
- `public/sw.js` — minimal service worker (icons only; never caches auth/data)
- `src/components/ServiceWorkerRegistrar.tsx` — registers the SW in production
- `public/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` — PWA icons
- `public/.well-known/assetlinks.json` — Digital Asset Links (see step 3)

## Prerequisites

- A supported JDK for the currently installed Bubblewrap/Android SDK toolchain (JDK 17 or newer as required by those tools)
- **Bubblewrap CLI**: `npm i -g @bubblewrap/cli`
  - On first `init`/`build`, Bubblewrap can offer to download the Android SDK and
    toolchain. Follow its current prompts and verify the installed JDK/SDK versions
    against the Bubblewrap release you use. Android Studio is not required by this guide.
- To sideload over USB: `brew install android-platform-tools` (gives you `adb`).
  Otherwise you can just copy the `.apk` to the phone and tap it.

## Build steps

Deployed domain: **https://www.recetasdetoti.com**
Application ID (package name): **`com.recetasdetoti.app`**

### 1. Initialize the TWA project (outside this repo)

```bash
mkdir -p ~/recetas-twa && cd ~/recetas-twa
bubblewrap init --manifest="https://www.recetasdetoti.com/manifest.webmanifest"
```

Bubblewrap reads the manifest and prompts for:

- **Application ID** (package name) — enter `com.recetasdetoti.app`. This is permanent.
- **App name / launcher name** — defaults from the manifest ("Las Recetas de Toti" / "Recetas").
- **Signing key** — let it generate a new keystore. **Save the keystore file and its
  passwords**; you need the same key to update the app later.

### 2. Build a signed APK

```bash
bubblewrap build
```

Output: `app-release-signed.apk` (for sideloading) and `app-release-bundle.aab`
(only needed for Play Store, which we are not using).

### 3. Wire up Digital Asset Links (removes the URL bar)

Without a matching Digital Asset Links statement, Chrome falls back to browser UI
instead of presenting the verified full-screen experience. The deployed site must
vouch for the APK's signing key.

Get the SHA-256 fingerprint of your signing key:

```bash
keytool -list -v -keystore ./android.keystore -alias android | grep SHA256
```

Compare the fingerprint with the entry in `public/.well-known/assetlinks.json`.
The checked-in fingerprint is a concrete key, not a placeholder: replace it with the
SHA-256 fingerprint of the key that signs the APK you install. Keep the package name
`com.recetasdetoti.app`. Then **redeploy to Vercel** and verify the JSON is reachable at
`https://www.recetasdetoti.com/.well-known/assetlinks.json`. Reinstall or relaunch the
APK and verify Chrome recognizes the Digital Asset Links relationship.

> Bubblewrap also prints the exact `assetlinks.json` content during `build` — you can
> copy it straight from there.

### 4. Install on your phone

USB (developer mode + USB debugging on):

```bash
adb install app-release-signed.apk
```

Or: copy the `.apk` to the phone (Drive, email, cable), open it, and allow
"install from unknown sources."

## Updating the app itself

- **Web content/feature changes**: deploy to Vercel; the TWA loads the live site.
- **Icon/name/package, signing key, or wrapper-configuration changes**: update
  Bubblewrap's config, rebuild, and distribute/install the resulting APK. Keep the
  same package identity and signing key for upgrades to an existing installation.

## Production checklist for OAuth in the app

Since the TWA points at the deployed domain, confirm the production environment has:

- `NEXTAUTH_URL` = `https://www.recetasdetoti.com`
- `NEXT_PUBLIC_API_URL` = `https://www.recetasdetoti.com`
- Google OAuth **Authorized redirect URI** includes
  `https://www.recetasdetoti.com/api/auth/callback/google`
