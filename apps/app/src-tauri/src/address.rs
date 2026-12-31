//! Which page the app shows.

use url::Url;

const LIVE: &str = "https://www.synergie.cc/at-AT/dashboard";

/// The dashboard. A debug build may be compiled for another address with
/// `TAURI_SYNERGIE_URL` (a phone has no environment to read at run time, and
/// Xcode only passes on names that start with TAURI); a release build always
/// shows the live one.
pub fn start() -> Url {
    let address = match option_env!("TAURI_SYNERGIE_URL") {
        Some(other) if cfg!(debug_assertions) => other,
        _ => LIVE,
    };
    Url::parse(address).expect("TAURI_SYNERGIE_URL ist keine Adresse")
}

/// The page in the normal browser where a person signs in for the app.
pub fn login(challenge: &str) -> Url {
    let mut url = start();
    url.set_path("/app-anmeldung");
    url.set_query(None);
    url.query_pairs_mut().append_pair("challenge", challenge);
    url
}
