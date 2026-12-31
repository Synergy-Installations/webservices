//! The one window: what it may show, and what happens without a connection.

use std::sync::{
    atomic::{AtomicUsize, Ordering},
    Mutex,
};

use tauri::{
    utils::config::BackgroundThrottlingPolicy,
    webview::{Color, PageLoadEvent, PageLoadPayload, WebviewWindowBuilder},
    App, AppHandle, Manager, Runtime, Theme, WebviewUrl, WebviewWindow,
};
use tauri_plugin_opener::OpenerExt;
use url::Url;

use crate::{
    address::{self, Target},
    files,
};

const LABEL: &str = "main";

#[derive(Default)]
pub struct Pages {
    /// A link that opened the app while the start page was still on.
    wanted: Mutex<Option<Url>>,
    /// Counts the pages that were asked for and the last one that came. Only
    /// Apple's web view needs this: it says nothing when a page fails.
    asked: AtomicUsize,
    came: AtomicUsize,
}

pub fn main<R: Runtime>(app: &AppHandle<R>) -> Option<WebviewWindow<R>> {
    app.get_webview_window(LABEL)
}

/// Brings the window to the front, also from the Dock or the taskbar.
#[cfg(desktop)]
pub fn show<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = main(app) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg(desktop)]
pub fn reload<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = main(app) {
        let _ = window.reload();
    }
}

#[cfg(desktop)]
pub fn go_home<R: Runtime>(app: &AppHandle<R>) {
    go(app, address::start());
}

#[cfg(desktop)]
pub fn run<R: Runtime>(app: &AppHandle<R>, script: &str) {
    if let Some(window) = main(app) {
        let _ = window.eval(script);
    }
}

/// On a Mac closing the window only hides it: the app stays in the Dock and
/// goes on telling about new messages, until it is quit.
#[cfg(target_os = "macos")]
pub fn on_window_event<R: Runtime>(window: &tauri::Window<R>, event: &tauri::WindowEvent) {
    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
        api.prevent_close();
        // A hidden full screen would leave an empty black one behind.
        if window.is_fullscreen().unwrap_or_default() {
            let _ = window.set_fullscreen(false);
        } else {
            let _ = window.hide();
        }
    }
}

fn go<R: Runtime>(app: &AppHandle<R>, page: Url) {
    if let Some(window) = main(app) {
        if let Err(error) = window.navigate(page) {
            eprintln!("Seite nicht geöffnet: {error}");
        }
    }
}

/// A link to the dashboard from a mail or a notification.
pub fn open<R: Runtime>(app: &AppHandle<R>, page: Url) {
    let page = address::at_home(page);
    if address::target_of(&page) != Target::Page {
        return;
    }
    *app.state::<Pages>().wanted.lock().unwrap() = Some(page.clone());
    go(app, page);
}

/// The same for the path of a notification that this computer showed itself.
#[cfg(desktop)]
pub fn open_path<R: Runtime>(app: &AppHandle<R>, path: &str) {
    show(app);
    if let Ok(page) = address::start().join(path) {
        open(app, page);
    }
}

fn open_outside<R: Runtime>(app: &AppHandle<R>, url: &Url) {
    let (app, url) = (app.clone(), url.clone());
    // Phones answer on the thread that is asking here: waiting for them on it
    // would freeze the app.
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(error) = app.opener().open_url(url.as_str(), None::<&str>) {
            eprintln!("Adresse nicht geöffnet: {error}");
        }
    });
}

/// Whether the window may go to an address. Everything it may not show is
/// passed on from here.
fn on_navigation<R: Runtime>(app: &AppHandle<R>, url: &Url) -> bool {
    let home = address::at_home(url.clone());
    if home != *url {
        go(app, home);
        return false;
    }
    match address::target_of(url) {
        Target::Page => {
            if *url == address::start() {
                let wanted = app.state::<Pages>().wanted.lock().unwrap().take();
                // The start page was a moment faster than the link.
                if let Some(page) = wanted.filter(|page| page != url) {
                    go(app, page);
                    return false;
                }
            }
            #[cfg(target_vendor = "apple")]
            expect(app, url);
            true
        }
        Target::Part => true,
        Target::Front => {
            go(app, address::start());
            false
        }
        Target::Outside => {
            open_outside(app, url);
            false
        }
        Target::Nowhere => false,
    }
}

/// Checks the connection while a page is on its way.
#[cfg(target_vendor = "apple")]
fn expect<R: Runtime>(app: &AppHandle<R>, page: &Url) {
    let turn = app.state::<Pages>().asked.fetch_add(1, Ordering::SeqCst) + 1;
    let (app, page) = (app.clone(), page.clone());
    tauri::async_runtime::spawn_blocking(move || {
        if can_reach(&page) {
            return;
        }
        let pages = app.state::<Pages>();
        let is_newest = pages.asked.load(Ordering::SeqCst) == turn;
        // Behind a proxy the page comes although we get no line ourselves.
        if is_newest && pages.came.load(Ordering::SeqCst) < turn {
            go(&app, address::waiting_after_failure(&page));
        }
    });
}

#[cfg(target_vendor = "apple")]
fn can_reach(page: &Url) -> bool {
    use std::{net::TcpStream, time::Duration};

    page.socket_addrs(|| None).is_ok_and(|places| {
        places
            .iter()
            .any(|place| TcpStream::connect_timeout(place, Duration::from_secs(8)).is_ok())
    })
}

fn on_page_load<R: Runtime>(window: &WebviewWindow<R>, load: &PageLoadPayload<'_>) {
    let pages = window.state::<Pages>();
    match load.event() {
        PageLoadEvent::Started => {
            pages
                .came
                .store(pages.asked.load(Ordering::SeqCst), Ordering::SeqCst);
            if address::target_of(load.url()) == Target::Page {
                pages.wanted.lock().unwrap().take();
            }
        }
        PageLoadEvent::Finished => {
            // Android and Windows show a page of their own when one fails.
            #[cfg(any(windows, target_os = "android"))]
            if let Some(page) = address::wanted_behind(load.url()) {
                let app = window.app_handle().clone();
                let _ = window.eval_with_callback("location.protocol", move |protocol| {
                    if protocol.contains("chrome-error") {
                        go(&app, address::waiting_after_failure(&page));
                    }
                });
            }
        }
    }
}

/// Tells the page that it runs in the app, before its own code starts.
fn introduction() -> String {
    format!(
        "Object.defineProperty(window,'__SYNERGIE_APP__',{{value:Object.freeze({{platform:'{}',version:'{}'}})}});",
        std::env::consts::OS,
        env!("CARGO_PKG_VERSION"),
    )
}

pub fn build<R: Runtime>(app: &App<R>, first: Option<Url>) -> tauri::Result<()> {
    let page = first
        .map(address::at_home)
        .filter(|page| address::target_of(page) == Target::Page)
        .unwrap_or_else(address::start);
    let waiting = address::waiting_for(&page);
    let path = format!("/?{}", waiting.query().unwrap_or_default());

    let handle = app.handle().clone();
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App(path.into()))
        .initialization_script(introduction())
        .on_navigation(move |url| on_navigation(&handle, url))
        .on_page_load(|window, load| on_page_load(&window, &load))
        .on_download(files::on_download)
        // Only parts of the dashboard have dark colours, so it stays light.
        .theme(Some(Theme::Light))
        .background_color(Color(255, 255, 255, 255))
        // New messages are also looked for while the window is covered.
        .background_throttling(BackgroundThrottlingPolicy::Disabled);

    // The preview would open pages past `on_navigation`; iOS: DevicePlugin.swift.
    #[cfg(target_os = "macos")]
    let window = window.allow_link_preview(false);

    #[cfg(desktop)]
    let window = {
        use tauri::webview::NewWindowResponse;

        let handle = app.handle().clone();
        window
            .title("Synergie")
            .inner_size(1280.0, 860.0)
            .min_inner_size(380.0, 560.0)
            .on_new_window(move |url, _| {
                if on_navigation(&handle, &url) {
                    go(&handle, url);
                }
                NewWindowResponse::Deny
            })
    };
    window.build()?;
    Ok(())
}
