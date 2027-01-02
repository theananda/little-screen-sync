# Android and iOS apps

The Little Screen app (`public/app/`) is packaged with [Capacitor](https://capacitorjs.com) in `mobile/`. The app's files are bundled inside it; videos play through `https://<your server>/embed.html`, because YouTube requires a real web address for its embedded player.

## One app, two modes

On first open the app asks **Who uses this device?**

| Choice | What opens | Sign-in |
|---|---|---|
| **My child** | `public/app/index.html`: pairing, then approved videos only | Device token from the pairing code |
| **Me, a parent** | `public/app/parent.html`: the same dashboard as `/parent/` | Email and password, or Google (Android and browser) |

- The dashboard code lives once, in `public/parent/dashboard.js` and `dashboard.css`. The server and `build-web.mjs` hand the same files to the app.
- In a browser, parents stay signed in with a cookie. The Android and iOS apps run from `https://localhost` / `capacitor://localhost`, where that cookie isn't sent, so the server gives them a token instead. Only those two addresses may use it (`APP_ORIGINS` in `server/index.js`).
- **Continue with Google (Android):** Google blocks its sign-in page inside app web views, so the app opens it in the phone's browser. Afterwards the server sends the browser to `littlescreen://auth` with a one-time code, and the app swaps the code for its token. The code works once, for 5 minutes, and only in the app that started the sign-in. `mobile/android-links.mjs` registers the return link. Google Cloud needs no extra setup. The iOS app doesn't have this button yet; parents there can create a password with **Forgot password?**
- **Kids mode:** a signed-in parent can tap **Kids mode** to hand over their own phone. The server signs them out there and turns the phone into a child device (`devices.parent_phone`) without a pairing code. The PIN signs them back in. On a child's own device the PIN can never open the dashboard.
- A paired device never opens the dashboard in the app. To change a device's mode, unpair it (child) or sign out (parent).
- Devices paired before this version stay paired.

## Android APK (automatic, no computer needed)

GitHub Actions builds Android for you (`.github/workflows/android.yml`):

| When | What you get |
|---|---|
| A push to `main` that changes `public/app/`, `public/base.css`, `public/parent/dashboard.*` or `mobile/`, or **Actions → Build Android app → Run workflow** | A test APK under the run's **Artifacts** |
| A version tag like `v2.1.0` (`release.yml`) | A signed `little-screen.apk` and `little-screen.aab` on the **Releases** page |

The website's **Download for Android** button links to `releases/latest/download/little-screen.apk`, so it always serves the newest release. Set the server variable `GITHUB_REPO` to turn it on.

Set the repository variable `LS_API` (**Settings → Secrets and variables → Actions → Variables**) to your server address if it isn't `https://kids.springsprouts.net`.

Releases need the signing secrets described in [MAINTAINERS.md](MAINTAINERS.md#android-signing-key). Use the same key for every release, or phones can't install updates over the old version.

## Building on your own computer

Needs Node.js 22+, plus Android Studio (Otter 2025.2 or newer) for Android, or a Mac with Xcode 26+ for iOS.

```bash
cd mobile
npm install
LS_API=https://kids.example.org npm run build:web
npm run add:android        # first time only
npx cap add ios            # first time only, Mac
npm run assets             # icons and splash screens from mobile/assets
LS_API=https://kids.example.org npm run sync
npm run open:android       # or: npm run open:ios
```

Forks: change `appId` in `mobile/capacitor.config.json` (default `net.springsprouts.kids`) **before** the first `cap add`, and replace the images in `mobile/assets/`.

## Store publishing notes

**Google Play.** Upload `little-screen.aab`. Fill in Data safety (no data from children, no sharing), target audience, and the privacy policy URL. New personal developer accounts need a 14-day closed test with 12 testers first; organization accounts don't.

**Apple App Store.** Archive in Xcode and upload. Don't choose the Kids Category: Apple requires a parental gate before every external link, and YouTube's player has links the app may not block. Give reviewers a demo parent login and explain that the videos play through YouTube's official embedded player. iPhone and iPad users can also install from Safari without the App Store (see the website).

## Policy notes

| YouTube API Services rule | How Little Screen meets it |
|---|---|
| Don't modify or obscure the player or its links | The player is shown untouched. "Up next" sits below it and starts only after a video ends. |
| Keep API data no more than 30 days | Caches are purged after 30 days. |
| Child-directed: no tracking or personalized ads | No ads or analytics. Videos play from `youtube-nocookie.com`. |
