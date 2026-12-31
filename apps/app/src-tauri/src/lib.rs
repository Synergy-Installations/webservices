//! Synergie Montagen: the dashboard as an app.

mod address;
mod badge;
mod error;
mod files;
mod login;
#[cfg(target_os = "macos")]
mod mac_notices;
#[cfg(desktop)]
mod menu;
mod push;
mod window;

use std::sync::Arc;

use tauri::{ipc::Invoke, Runtime};
use tauri_plugin_deep_link::DeepLinkExt;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    // Has to come first: a second start only shows the window that is open.
    #[cfg(desktop)]
    let builder = builder
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            window::show(app)
        }))
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED,
                )
                .build(),
        )
        .menu(menu::build)
        .on_menu_event(menu::on_event);
    #[cfg(target_os = "macos")]
    let builder = builder.on_window_event(window::on_window_event);
    let builder = builder
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_device::init())
        .plugin(tauri_plugin_opener::init());
    #[cfg(mobile)]
    let builder = builder.plugin(tauri_plugin_notifications::init());

    #[cfg_attr(not(debug_assertions), allow(unused_mut))]
    let mut context = tauri::generate_context!();
    #[cfg(debug_assertions)]
    reach_test_address(context.config_mut());

    builder
        .manage(files::Downloads::default())
        .manage(login::Login::default())
        .manage(window::Pages::default())
        .invoke_handler(only_for_our_pages(tauri::generate_handler![
            login::login_start,
            login::login_take,
            push::push_state,
            push::push_register,
            push::notice_show,
            badge::badge_set,
            files::file_open,
            files::file_save,
            files::file_share,
        ]))
        .setup(|app| {
            #[cfg(debug_assertions)]
            allow_test_address(app)?;
            #[cfg(target_os = "macos")]
            if mac_notices::is_possible() {
                let handle = app.handle().clone();
                mac_notices::listen(move |link| window::open_path(&handle, &link));
            }

            let handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                for link in event.urls() {
                    login::receive(&handle, &link);
                    window::open(&handle, link);
                }
            });
            // A link may also be what starts the app.
            let links = app.deep_link().get_current()?.unwrap_or_default();
            for link in &links {
                login::receive(app.handle(), link);
            }
            window::build(app, links.into_iter().next())?;
            Ok(())
        })
        .build(context)
        .expect("Synergie Montagen konnte nicht starten")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                window::show(_app);
            }
        });
}

/// Lets only the dashboard and the sign-in call the app, not the public pages
/// of the same site: Tauri's own rights end at the name of the site.
fn only_for_our_pages<R: Runtime>(
    commands: impl Fn(Invoke<R>) -> bool + Send + Sync + 'static,
) -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    let commands = Arc::new(commands);
    move |invoke| {
        let commands = commands.clone();
        // Not on the main thread, which is the one that knows the address.
        tauri::async_runtime::spawn_blocking(move || {
            let page = invoke.message.webview_ref().url();
            if page.is_ok_and(|page| address::may_use_app(&page)) {
                commands(invoke);
            } else {
                invoke.resolver.reject("not for this page");
            }
        });
        true
    }
}

/// Lets the start page look for a connection to a test address.
#[cfg(debug_assertions)]
fn reach_test_address(config: &mut tauri::Config) {
    use tauri::utils::config::Csp;

    let origin = address::start().origin().ascii_serialization();
    if let Some(Csp::Policy(policy)) = &mut config.app.security.csp {
        policy.push(' ');
        policy.push_str(&origin);
    }
}

/// Gives a test address the same rights the live dashboard has.
#[cfg(debug_assertions)]
fn allow_test_address(app: &tauri::App) -> tauri::Result<()> {
    allow_at_test_address(app, "test", include_str!("../capabilities/dashboard.json"))?;
    #[cfg(mobile)]
    allow_at_test_address(
        app,
        "test-notices",
        include_str!("../capabilities/notices.json"),
    )?;
    Ok(())
}

#[cfg(debug_assertions)]
fn allow_at_test_address(app: &tauri::App, name: &str, capability: &str) -> tauri::Result<()> {
    use tauri::Manager;

    let mut capability: serde_json::Value = serde_json::from_str(capability)?;
    let origin = address::start().origin().ascii_serialization();
    capability["identifier"] = name.into();
    capability["remote"]["urls"] = serde_json::json!([format!("{origin}/*")]);
    app.add_capability(capability.to_string())
}
