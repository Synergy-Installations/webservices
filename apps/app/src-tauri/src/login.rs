//! Sign-in through the browser (PKCE): on a phone in the system's own sheet
//! over the app, on a computer in the normal browser.
//!
//! The app makes a secret and opens the browser with only its hash. The
//! browser sends a one-time code back through `cc.synergie.montagen://`. The
//! page then trades code and secret for a session; either one alone is
//! worth nothing.

use std::{
    fs,
    path::PathBuf,
    sync::Mutex,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, Runtime, State};
use url::Url;

use crate::{address, error::Result, window};

const SCHEME: &str = "cc.synergie.montagen";
const HOST: &str = "anmeldung";
/// How long a person may take in the browser.
const VALID_FOR: Duration = Duration::from_secs(10 * 60);

/// The code the browser sent back, until the page picks it up.
#[derive(Default)]
pub struct Login {
    code: Mutex<Option<String>>,
}

/// Kept in a file: Android may end the app while the browser is in front.
#[derive(Serialize, Deserialize)]
struct Pending {
    verifier: String,
    started: u64,
}

#[derive(Serialize)]
pub struct Returned {
    code: String,
    verifier: String,
}

/// Whether the person still has the browser open or has closed it already.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
// Every system only ever gives one of the two.
#[allow(dead_code)]
pub enum Browser {
    Open,
    Closed,
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|time| time.as_secs())
        .unwrap_or_default()
}

fn challenge_of(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
}

fn pending_file<R: Runtime>(app: &AppHandle<R>) -> Result<PathBuf> {
    let folder = app.path().app_local_data_dir()?;
    fs::create_dir_all(&folder)?;
    Ok(folder.join("login.json"))
}

/// The code from a link back into the app; anything else is not for us.
fn code_in(link: &Url) -> Option<String> {
    if link.scheme() != SCHEME || link.host_str() != Some(HOST) {
        return None;
    }
    let code = link
        .query_pairs()
        .find_map(|(key, value)| (key == "code").then(|| value.into_owned()))?;
    let is_plain = code
        .bytes()
        .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_');
    (is_plain && (20..=128).contains(&code.len())).then_some(code)
}

/// Keeps the code of a link and tells the page that it can pick it up.
pub fn receive<R: Runtime>(app: &AppHandle<R>, link: &Url) {
    let Some(code) = code_in(link) else {
        return;
    };
    *app.state::<Login>().code.lock().unwrap() = Some(code);
    if let Some(window) = window::main(app) {
        // Without the code: the page asks for it, and only our page may.
        let _ = window.eval("window.dispatchEvent(new Event('synergie:login'))");
    }
    #[cfg(desktop)]
    window::show(app);
}

#[cfg(desktop)]
async fn open_browser<R: Runtime>(app: &AppHandle<R>, page: &Url) -> Result<Browser> {
    use tauri_plugin_opener::OpenerExt;

    app.opener().open_url(page.as_str(), None::<&str>)?;
    Ok(Browser::Open)
}

#[cfg(target_os = "android")]
async fn open_browser<R: Runtime>(app: &AppHandle<R>, page: &Url) -> Result<Browser> {
    use tauri_plugin_device::DeviceExt;

    app.device().open_tab(page.as_str()).await?;
    Ok(Browser::Open)
}

/// iOS hands the link back itself, together with closing its sheet.
#[cfg(target_os = "ios")]
async fn open_browser<R: Runtime>(app: &AppHandle<R>, page: &Url) -> Result<Browser> {
    use tauri_plugin_device::DeviceExt;

    let link = app.device().sign_in(page.as_str(), SCHEME).await?;
    if let Some(link) = link.and_then(|link| Url::parse(&link).ok()) {
        receive(app, &link);
    }
    Ok(Browser::Closed)
}

/// Opens the browser for signing in.
#[tauri::command]
pub async fn login_start<R: Runtime>(
    app: AppHandle<R>,
    login: State<'_, Login>,
) -> Result<Browser> {
    let mut secret = [0u8; 32];
    getrandom::fill(&mut secret)?;
    let verifier = URL_SAFE_NO_PAD.encode(secret);
    let challenge = challenge_of(&verifier);

    login.code.lock().unwrap().take();
    let pending = Pending {
        verifier,
        started: now(),
    };
    fs::write(pending_file(&app)?, serde_json::to_vec(&pending)?)?;
    open_browser(&app, &address::login(&challenge)).await
}

/// Code and secret of a finished sign-in, once; `null` if there is none.
#[tauri::command]
pub async fn login_take<R: Runtime>(
    app: AppHandle<R>,
    login: State<'_, Login>,
) -> Result<Option<Returned>> {
    let Some(code) = login.code.lock().unwrap().take() else {
        return Ok(None);
    };
    let file = pending_file(&app)?;
    let Ok(content) = fs::read(&file) else {
        return Ok(None);
    };
    fs::remove_file(&file)?;
    let pending: Pending = serde_json::from_slice(&content)?;
    if now().saturating_sub(pending.started) > VALID_FOR.as_secs() {
        return Ok(None);
    }
    Ok(Some(Returned {
        code,
        verifier: pending.verifier,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn code(link: &str) -> Option<String> {
        code_in(&Url::parse(link).unwrap())
    }

    #[test]
    fn challenge_is_the_one_from_rfc_7636() {
        assert_eq!(
            challenge_of("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"),
            "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
        );
    }

    #[test]
    fn reads_the_code_of_our_own_link_only() {
        let good = "abcdefghijklmnopqrstuvwxyz-_0123";
        assert_eq!(
            code(&format!("cc.synergie.montagen://anmeldung?code={good}")),
            Some(good.into())
        );
        assert_eq!(code(&format!("https://anmeldung?code={good}")), None);
        assert_eq!(
            code(&format!("cc.synergie.montagen://andere?code={good}")),
            None
        );
        assert_eq!(code("cc.synergie.montagen://anmeldung"), None);
        assert_eq!(code("cc.synergie.montagen://anmeldung?code=kurz"), None);
        assert_eq!(
            code("cc.synergie.montagen://anmeldung?code=%3Cscript%3Eabcdefghijklmnop"),
            None
        );
    }
}
