use std::{
    fs,
    path::{Path, PathBuf},
};

use serde::de::DeserializeOwned;
use tauri::{plugin::PluginApi, AppHandle, Manager, Runtime};

use crate::{Outcome, Result, Status};

pub fn init<R: Runtime, C: DeserializeOwned>(
    app: &AppHandle<R>,
    _api: PluginApi<R, C>,
) -> Result<Device<R>> {
    Ok(Device(app.clone()))
}

pub struct Device<R: Runtime>(AppHandle<R>);

/// "Angebot.pdf", then "Angebot (1).pdf": never writes over a file.
fn free_path(folder: &Path, name: &Path) -> PathBuf {
    let stem = name.file_stem().unwrap_or_default().to_string_lossy();
    let extension = name
        .extension()
        .map(|extension| format!(".{}", extension.to_string_lossy()))
        .unwrap_or_default();
    let mut path = folder.join(format!("{stem}{extension}"));
    let mut count = 1;
    while path.exists() {
        path = folder.join(format!("{stem} ({count}){extension}"));
        count += 1;
    }
    path
}

impl<R: Runtime> Device<R> {
    /// Puts a copy into the downloads folder, like a browser.
    pub async fn save_file(&self, path: PathBuf, _mime: String) -> Result<Outcome> {
        let folder = self.0.path().download_dir()?;
        let name = path.file_name().unwrap_or_default();
        fs::copy(&path, free_path(&folder, Path::new(name)))?;
        Ok(Outcome {
            status: Status::Done,
        })
    }

    /// A computer has no such sheet everywhere, so the file is saved.
    pub async fn share_file(&self, path: PathBuf, mime: String) -> Result<Outcome> {
        self.save_file(path, mime).await
    }
}
