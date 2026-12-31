//! Notifications on the phone. The page only ever gets the device token or a
//! reason why there is none.

use serde::Serialize;
use tauri::{AppHandle, Runtime};

use crate::error::Result;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PushState {
    /// "granted", "denied" or "prompt".
    permission: String,
    /// Whether this build and device can receive anything at all.
    is_available: bool,
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
#[cfg_attr(desktop, allow(dead_code))]
pub enum Registration {
    Registered {
        platform: &'static str,
        token: String,
    },
    Denied,
    /// No Firebase or Apple key in this build, or no connection to them.
    Unavailable {
        reason: String,
    },
}

#[cfg(mobile)]
mod imp {
    use std::time::Duration;

    use tauri_plugin_device::DeviceExt;
    use tauri_plugin_notifications::{NotificationsExt, PermissionState};
    use tokio::time::timeout;

    use super::*;

    /// The plugin's own limit does not hold on an iPhone.
    const LONGEST: Duration = Duration::from_secs(20);

    const PLATFORM: &str = if cfg!(target_os = "ios") {
        "ios"
    } else {
        "android"
    };

    pub async fn state<R: Runtime>(app: &AppHandle<R>) -> Result<PushState> {
        Ok(PushState {
            permission: app.notifications().permission_state().await?.to_string(),
            is_available: app.device().can_receive_push()?,
        })
    }

    pub async fn register<R: Runtime>(app: &AppHandle<R>) -> Result<Registration> {
        let notifications = app.notifications();
        // Asked first and only if needed: on Android the plugin never answers
        // a second request, and asking while registering would end the app
        // when Firebase is missing.
        let mut permission = notifications.permission_state().await?;
        if permission != PermissionState::Granted {
            permission = notifications.request_permission().await?;
        }
        if permission != PermissionState::Granted {
            return Ok(Registration::Denied);
        }
        if !app.device().can_receive_push()? {
            return Ok(Registration::Unavailable {
                reason: "Dieser Bau hat keinen Schlüssel für Mitteilungen.".into(),
            });
        }
        Ok(
            match notifications.register_for_push_notifications().await {
                Ok(token) => Registration::Registered {
                    platform: PLATFORM,
                    token,
                },
                Err(error) => Registration::Unavailable {
                    reason: error.to_string(),
                },
            },
        )
    }
}

#[cfg(desktop)]
mod imp {
    use super::*;

    pub async fn state<R: Runtime>(_app: &AppHandle<R>) -> Result<PushState> {
        Ok(PushState {
            permission: "denied".into(),
            is_available: false,
        })
    }

    pub async fn register<R: Runtime>(_app: &AppHandle<R>) -> Result<Registration> {
        Ok(Registration::Unavailable {
            reason: "Am Computer gibt es keine Mitteilungen von außen.".into(),
        })
    }
}

#[tauri::command]
pub async fn push_state<R: Runtime>(app: AppHandle<R>) -> Result<PushState> {
    imp::state(&app).await
}

/// Asks for permission if needed and returns the address for push messages.
#[tauri::command]
pub async fn push_register<R: Runtime>(app: AppHandle<R>) -> Result<Registration> {
    imp::register(&app).await
}
