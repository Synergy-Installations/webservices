//! Showing, saving and passing on files. The page has already loaded them with its own
//! session, so no address or cookie ever leaves the web view.

use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Deserialize;
use tauri::{webview::DownloadEvent, AppHandle, Manager, Runtime, Webview};
use tauri_plugin_device::{DeviceExt, Outcome};

use crate::error::Result;

/// Another app may still be reading a file that was passed on.
const KEEP_FOR: Duration = Duration::from_secs(60 * 60);

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageFile {
    name: String,
    mime: String,
    /// Base64: Android has no way to pass raw bytes out of a web page.
    content: String,
}

/// Downloads the web view is working on: address to file.
#[derive(Default)]
pub struct Downloads(Mutex<HashMap<String, PathBuf>>);

/// A name that stays in our folder and that every system accepts.
fn safe_name(name: &str) -> String {
    let name: String = name
        .chars()
        .map(|character| match character {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '-',
            other if other.is_control() => '-',
            other => other,
        })
        .take(120)
        .collect();
    let name = name.trim().trim_start_matches('.');
    if name.is_empty() {
        "Datei".into()
    } else {
        name.into()
    }
}

/// A free place in the app's own cache. Older files are removed, so nothing
/// about a customer stays behind.
fn place<R: Runtime>(app: &AppHandle<R>, name: &str) -> Result<PathBuf> {
    let root = app.path().app_cache_dir()?.join("weitergabe");
    fs::create_dir_all(&root)?;
    for entry in fs::read_dir(&root)?.flatten() {
        let age = entry
            .metadata()
            .and_then(|data| data.modified())
            .ok()
            .and_then(|time| time.elapsed().ok());
        if age.is_none_or(|age| age > KEEP_FOR) {
            let _ = fs::remove_dir_all(entry.path());
        }
    }
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_nanos();
    let folder = root.join(stamp.to_string());
    fs::create_dir_all(&folder)?;
    Ok(folder.join(safe_name(name)))
}

fn put_down<R: Runtime>(app: &AppHandle<R>, file: &PageFile) -> Result<PathBuf> {
    let path = place(app, &file.name)?;
    fs::write(&path, STANDARD.decode(&file.content)?)?;
    Ok(path)
}

/// What a device only shows and never runs. Customers send in files too.
fn is_harmless(path: &Path) -> bool {
    const KINDS: [&str; 13] = [
        "pdf", "jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "tif", "tiff", "mp4", "mov",
        "txt",
    ];
    path.extension()
        .is_some_and(|kind| KINDS.contains(&kind.to_string_lossy().to_lowercase().as_str()))
}

/// Shows a file with what the device has for it; others are saved.
#[tauri::command]
pub async fn file_open<R: Runtime>(app: AppHandle<R>, file: PageFile) -> Result<Outcome> {
    let path = put_down(&app, &file)?;
    if !is_harmless(&path) {
        return Ok(app.device().save_file(path, file.mime).await?);
    }
    #[cfg(mobile)]
    return Ok(app.device().open_file(path, file.mime).await?);
    #[cfg(desktop)]
    {
        use tauri_plugin_opener::OpenerExt;

        app.opener()
            .open_path(path.to_string_lossy(), None::<&str>)?;
        Ok(Outcome::DONE)
    }
}

/// Lets the person choose where to keep the file; on a computer it goes to
/// the downloads folder.
#[tauri::command]
pub async fn file_save<R: Runtime>(app: AppHandle<R>, file: PageFile) -> Result<Outcome> {
    let path = put_down(&app, &file)?;
    Ok(app.device().save_file(path, file.mime).await?)
}

/// Opens the system's sheet for passing the file on (mail, messenger …).
#[tauri::command]
pub async fn file_share<R: Runtime>(app: AppHandle<R>, file: PageFile) -> Result<Outcome> {
    let path = put_down(&app, &file)?;
    Ok(app.device().share_file(path, file.mime).await?)
}

/// Ordinary download links (`download`, `blob:`) on Mac, Windows and iPhone.
///
/// The web view only gets to write into our cache; we then save the file. On
/// a Mac it would otherwise stop at a question about the downloads folder, on
/// an iPhone the file would end up where nobody finds it. Android never calls
/// this, there the device plugin steps in.
pub fn on_download<R: Runtime>(webview: Webview<R>, event: DownloadEvent<'_>) -> bool {
    let app = webview.app_handle().clone();
    let downloads = app.state::<Downloads>();
    match event {
        DownloadEvent::Requested { url, destination } => {
            let name = destination
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .into_owned();
            let Ok(path) = place(&app, &name) else {
                return false;
            };
            destination.clone_from(&path);
            downloads.0.lock().unwrap().insert(url.into(), path);
        }
        DownloadEvent::Finished { url, success, .. } => {
            let path = downloads.0.lock().unwrap().remove(url.as_str());
            if let (Some(path), true) = (path, success) {
                let app = app.clone();
                tauri::async_runtime::spawn(async move {
                    let mime = "application/octet-stream".into();
                    if let Err(error) = app.device().save_file(path, mime).await {
                        eprintln!("Datei nicht gesichert: {error}");
                    }
                });
            }
        }
        _ => {}
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_normal_names() {
        assert_eq!(
            safe_name("Angebot 12 – Müller.pdf"),
            "Angebot 12 – Müller.pdf"
        );
    }

    #[test]
    fn runs_nothing() {
        assert!(is_harmless(Path::new("Plan.PDF")));
        for name in [
            "Rechnung.pdf.exe",
            "start.command",
            "seite.html",
            "plan.svg",
            "pdf",
        ] {
            assert!(!is_harmless(Path::new(name)), "{name}");
        }
    }

    #[test]
    fn never_leaves_the_folder() {
        assert_eq!(safe_name("../../etc/passwd"), "-..-etc-passwd");
        assert_eq!(safe_name(".."), "Datei");
        assert_eq!(safe_name("  "), "Datei");
        assert_eq!(safe_name("a\u{0}b"), "a-b");
    }
}
