//! Synergie Montagen: the dashboard as an app.

mod address;
mod error;
mod files;
mod login;
mod push;

use tauri::{webview::WebviewWindowBuilder, WebviewUrl};
use tauri_plugin_deep_link::DeepLinkExt;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_device::init())
        .plugin(tauri_plugin_opener::init());
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_notifications::init());

    builder
        .manage(files::Downloads::default())
        .manage(login::Login::default())
        .invoke_handler(tauri::generate_handler![
            login::login_start,
            login::login_take,
            push::push_state,
            push::push_register,
            files::file_save,
            files::file_share,
        ])
        .setup(|app| {
            #[cfg(debug_assertions)]
            allow_test_address(app)?;

            // A link may also be what starts the app.
            let handle = app.handle().clone();
            app.deep_link()
                .on_open_url(move |event| login::receive(&handle, &event.urls()));
            if let Some(links) = app.deep_link().get_current()? {
                login::receive(app.handle(), &links);
            }

            let window =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::External(address::start()))
                    .on_download(files::on_download);
            #[cfg(desktop)]
            let window = window
                .title("Synergie Montagen")
                .inner_size(1280.0, 860.0)
                .min_inner_size(380.0, 560.0);
            window.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Synergie Montagen konnte nicht starten");
}

/// Gives a test address the same rights the live dashboard has.
#[cfg(debug_assertions)]
fn allow_test_address(app: &tauri::App) -> tauri::Result<()> {
    use tauri::Manager;

    let mut capability: serde_json::Value =
        serde_json::from_str(include_str!("../capabilities/dashboard.json"))?;
    let origin = address::start().origin().ascii_serialization();
    capability["identifier"] = "test-address".into();
    capability["remote"]["urls"] = serde_json::json!([format!("{origin}/*")]);
    app.add_capability(capability.to_string())
}
