// Lets the phone's browser hand parents back to the app after "Continue with Google":
// registers littlescreen://auth in the Android project. Run once after "npx cap add android"
// (running it again changes nothing).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, "android", "app", "src", "main", "AndroidManifest.xml");
const xml = fs.readFileSync(file, "utf8");
if (xml.includes('android:scheme="littlescreen"')) { console.log("Return link already registered."); process.exit(0); }
const filter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="littlescreen" android:host="auth" />
            </intent-filter>
`;
const at = xml.indexOf("</activity>", xml.indexOf('android:name=".MainActivity"'));
if (at < 0) { console.error("Couldn't find MainActivity in AndroidManifest.xml."); process.exit(1); }
fs.writeFileSync(file, xml.slice(0, at).trimEnd() + "\n" + filter + "\n        " + xml.slice(at));
console.log("Registered littlescreen://auth.");
