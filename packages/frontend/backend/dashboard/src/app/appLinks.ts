/**
 * What phones ask our domain before a link to the dashboard opens in the app
 * — pure. Null while the value is not set: then links open in the browser.
 */

/** Identifier of the app, see apps/app/src-tauri/tauri.conf.json. */
const APP_ID = "cc.synergie.montagen";
/** The same paths as in tauri.conf.json. */
const PATHS = ["/at-AT/dashboard", "/en/dashboard"];

/** apple-app-site-association for the team id of the Apple account. */
export function appleAppLinks(teamId: string | undefined): object | null {
  if (!teamId || !/^[A-Z0-9]{10}$/.test(teamId)) return null;
  return {
    applinks: {
      details: [
        {
          appIDs: [`${teamId}.${APP_ID}`],
          components: PATHS.flatMap((path) => [
            { "/": path },
            { "/": `${path}/*` },
          ]),
        },
      ],
    },
  };
}

const FINGERPRINT = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/;

/**
 * assetlinks.json for the certificates the app is signed with (SHA-256,
 * several with a comma: Google Play signs with its own).
 */
export function androidAppLinks(
  fingerprints: string | undefined
): object[] | null {
  const valid = (fingerprints ?? "")
    .split(",")
    .map((entry) => entry.trim().toUpperCase())
    .filter((entry) => FINGERPRINT.test(entry));
  if (!valid.length) return null;
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: APP_ID,
        sha256_cert_fingerprints: valid,
      },
    },
  ];
}
