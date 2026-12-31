//! Notifications. A phone gets them from outside, through Apple or Google; a
//! computer shows them itself while the app is running.

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Runtime};

use crate::error::Result;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PushState {
    /// "granted", "denied" or "prompt".
    permission: String,
    /// Whether this build and device can show anything at all.
    is_available: bool,
}

#[derive(Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum Registration {
    /// A phone: messages can be sent to this token.
    #[cfg_attr(desktop, allow(dead_code))]
    Registered {
        platform: &'static str,
        token: String,
    },
    /// A computer: the page calls `notice_show` when there is something new.
    #[cfg_attr(mobile, allow(dead_code))]
    Local,
    #[cfg_attr(windows, allow(dead_code))]
    Denied,
    /// No Firebase or Apple key in this build, or no connection to them.
    Unavailable { reason: String },
}

#[derive(Deserialize)]
#[cfg_attr(mobile, allow(dead_code))]
pub struct Notice {
    title: String,
    body: String,
    /// Path in the dashboard that a click leads to.
    link: String,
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
        let answer = timeout(LONGEST, notifications.register_for_push_notifications()).await;
        Ok(match answer {
            Ok(Ok(token)) => Registration::Registered {
                platform: PLATFORM,
                token,
            },
            Ok(Err(error)) => Registration::Unavailable {
                reason: error.to_string(),
            },
            Err(_) => Registration::Unavailable {
                reason: "Der Dienst für Mitteilungen antwortet nicht.".into(),
            },
        })
    }

    /// A phone hears of new messages from outside.
    pub async fn show<R: Runtime>(_app: &AppHandle<R>, _notice: Notice) -> Result<()> {
        Ok(())
    }
}

#[cfg(target_os = "macos")]
mod imp {
    use tauri::async_runtime::spawn_blocking;

    use super::*;
    use crate::mac_notices;

    pub async fn state<R: Runtime>(_app: &AppHandle<R>) -> Result<PushState> {
        let is_available = mac_notices::is_possible();
        let permission = if is_available {
            spawn_blocking(mac_notices::permission).await?
        } else {
            "denied"
        };
        Ok(PushState {
            permission: permission.into(),
            is_available,
        })
    }

    pub async fn register<R: Runtime>(_app: &AppHandle<R>) -> Result<Registration> {
        if !mac_notices::is_possible() {
            return Ok(Registration::Unavailable {
                reason: "Nur das fertige Programm darf Mitteilungen zeigen.".into(),
            });
        }
        Ok(if spawn_blocking(mac_notices::ask).await? {
            Registration::Local
        } else {
            Registration::Denied
        })
    }

    pub async fn show<R: Runtime>(_app: &AppHandle<R>, notice: Notice) -> Result<()> {
        if mac_notices::is_possible() {
            mac_notices::show(&notice.title, &notice.body, &notice.link);
        }
        Ok(())
    }
}

#[cfg(not(any(mobile, target_os = "macos")))]
mod imp {
    use super::*;

    pub async fn state<R: Runtime>(_app: &AppHandle<R>) -> Result<PushState> {
        Ok(PushState {
            permission: "granted".into(),
            is_available: cfg!(windows),
        })
    }

    pub async fn register<R: Runtime>(_app: &AppHandle<R>) -> Result<Registration> {
        Ok(if cfg!(windows) {
            Registration::Local
        } else {
            Registration::Unavailable {
                reason: "Hier gibt es keine Mitteilungen.".into(),
            }
        })
    }

    #[cfg(windows)]
    pub async fn show<R: Runtime>(app: &AppHandle<R>, notice: Notice) -> Result<()> {
        use tauri_winrt_notification::Toast;

        use crate::window;

        // Windows shows nothing for a program it has no installed entry for.
        let program = if cfg!(debug_assertions) {
            Toast::POWERSHELL_APP_ID.to_string()
        } else {
            app.config().identifier.clone()
        };
        let app = app.clone();
        Toast::new(&program)
            .title(&notice.title)
            .text1(&notice.body)
            .on_activated(move |_| {
                window::open_path(&app, &notice.link);
                Ok(())
            })
            .show()?;
        Ok(())
    }

    #[cfg(not(windows))]
    pub async fn show<R: Runtime>(_app: &AppHandle<R>, _notice: Notice) -> Result<()> {
        Ok(())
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

#[tauri::command]
pub async fn notice_show<R: Runtime>(app: AppHandle<R>, notice: Notice) -> Result<()> {
    imp::show(&app, notice).await
}
