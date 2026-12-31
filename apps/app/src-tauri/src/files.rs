//! Saving and passing on files. The page has already loaded them with its own
//! session, so no address or cookie ever leaves the web view.

use std::{fs, path::PathBuf};

use base64::{engine::general_purpose::STANDARD, Engine};
use serde::Deserialize;
use tauri::{AppHandle, Manager, Runtime};
use tauri_plugin_device::{DeviceExt, Outcome};

use crate::error::Result;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PageFile {
    name: String,
    mime: String,
    /// Base64: Android has no way to pass raw bytes out of a web page.
    content: String,
}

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

/// Puts the file where the system can read it. The folder is emptied first,
/// so no customer file stays behind for longer than needed.
fn put_down<R: Runtime>(app: &AppHandle<R>, file: &PageFile) -> Result<PathBuf> {
    let folder = app.path().app_cache_dir()?.join("weitergabe");
    if folder.exists() {
        fs::remove_dir_all(&folder)?;
    }
    fs::create_dir_all(&folder)?;
    let path = folder.join(safe_name(&file.name));
    fs::write(&path, STANDARD.decode(&file.content)?)?;
    Ok(path)
}

/// Lets the person choose where to keep the file.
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

#[cfg(test)]
mod tests {
    use super::safe_name;

    #[test]
    fn keeps_normal_names() {
        assert_eq!(
            safe_name("Angebot 12 – Müller.pdf"),
            "Angebot 12 – Müller.pdf"
        );
    }

    #[test]
    fn never_leaves_the_folder() {
        assert_eq!(safe_name("../../etc/passwd"), "-..-etc-passwd");
        assert_eq!(safe_name(".."), "Datei");
        assert_eq!(safe_name("  "), "Datei");
        assert_eq!(safe_name("a\u{0}b"), "a-b");
    }
}
