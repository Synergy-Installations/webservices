use std::path::PathBuf;

use serde::{de::DeserializeOwned, Deserialize, Serialize};
use tauri::{
    plugin::{PluginApi, PluginHandle},
    AppHandle, Runtime,
};

use crate::{Outcome, Result};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_device);

pub fn init<R: Runtime, C: DeserializeOwned>(
    _app: &AppHandle<R>,
    api: PluginApi<R, C>,
) -> Result<Device<R>> {
    #[cfg(target_os = "android")]
    let handle = api.register_android_plugin("cc.synergie.device", "DevicePlugin")?;
    #[cfg(target_os = "ios")]
    let handle = api.register_ios_plugin(init_plugin_device)?;
    Ok(Device(handle))
}

pub struct Device<R: Runtime>(PluginHandle<R>);

#[derive(Serialize)]
struct File {
    path: PathBuf,
    mime: String,
}

impl<R: Runtime> Device<R> {
    /// Asks where to keep the file and puts a copy there.
    pub async fn save_file(&self, path: PathBuf, mime: String) -> Result<Outcome> {
        Ok(self
            .0
            .run_mobile_plugin_async("saveFile", File { path, mime })
            .await?)
    }

    /// Opens the system's sheet for passing on. Android does not say whether
    /// the person went through with it.
    pub async fn share_file(&self, path: PathBuf, mime: String) -> Result<Outcome> {
        Ok(self
            .0
            .run_mobile_plugin_async("shareFile", File { path, mime })
            .await?)
    }

    /// Whether this build carries what push needs.
    pub fn can_receive_push(&self) -> Result<bool> {
        #[derive(Deserialize)]
        struct Answer {
            value: bool,
        }
        Ok(self
            .0
            .run_mobile_plugin::<Answer>("canReceivePush", ())?
            .value)
    }
}
