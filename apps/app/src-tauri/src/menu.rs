//! The menu on a computer, in German.

use tauri::{
    menu::{Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu},
    AppHandle, Runtime,
};

use crate::window;

const HOME: &str = "home";
const RELOAD: &str = "reload";
const BACK: &str = "back";
const FORWARD: &str = "forward";

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let item =
        |id: &str, text: &str, keys: &str| MenuItem::with_id(app, id, text, true, Some(keys));
    let line = || PredefinedMenuItem::separator(app);
    let (back, forward) = if cfg!(target_os = "macos") {
        ("Cmd+[", "Cmd+]")
    } else {
        ("Alt+Left", "Alt+Right")
    };

    let menu = Menu::new(app)?;
    #[cfg(target_os = "macos")]
    menu.append(&Submenu::with_items(
        app,
        "Synergie Montagen",
        true,
        &[
            &PredefinedMenuItem::about(app, Some("Über Synergie Montagen"), None)?,
            &line()?,
            &PredefinedMenuItem::services(app, Some("Dienste"))?,
            &line()?,
            &PredefinedMenuItem::hide(app, Some("Synergie Montagen ausblenden"))?,
            &PredefinedMenuItem::hide_others(app, Some("Andere ausblenden"))?,
            &PredefinedMenuItem::show_all(app, Some("Alle einblenden"))?,
            &line()?,
            &PredefinedMenuItem::quit(app, Some("Synergie Montagen beenden"))?,
        ],
    )?)?;

    let edit = Submenu::new(app, "Bearbeiten", true)?;
    #[cfg(target_os = "macos")]
    edit.append_items(&[
        &PredefinedMenuItem::undo(app, Some("Widerrufen"))?,
        &PredefinedMenuItem::redo(app, Some("Wiederholen"))?,
        &line()?,
    ])?;
    edit.append_items(&[
        &PredefinedMenuItem::cut(app, Some("Ausschneiden"))?,
        &PredefinedMenuItem::copy(app, Some("Kopieren"))?,
        &PredefinedMenuItem::paste(app, Some("Einfügen"))?,
        &PredefinedMenuItem::select_all(app, Some("Alles auswählen"))?,
    ])?;
    menu.append(&edit)?;

    let view = Submenu::with_items(
        app,
        "Ansicht",
        true,
        &[
            &item(HOME, "Übersicht", "CmdOrCtrl+Shift+H")?,
            &item(RELOAD, "Neu laden", "CmdOrCtrl+R")?,
            &line()?,
            &item(BACK, "Zurück", back)?,
            &item(FORWARD, "Vorwärts", forward)?,
        ],
    )?;
    #[cfg(target_os = "macos")]
    view.append_items(&[
        &line()?,
        &PredefinedMenuItem::fullscreen(app, Some("Vollbild"))?,
    ])?;
    menu.append(&view)?;

    menu.append(&Submenu::with_items(
        app,
        "Fenster",
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some("Minimieren"))?,
            &PredefinedMenuItem::close_window(app, Some("Schließen"))?,
        ],
    )?)?;
    Ok(menu)
}

pub fn on_event<R: Runtime>(app: &AppHandle<R>, event: MenuEvent) {
    match event.id().as_ref() {
        HOME => window::go_home(app),
        RELOAD => window::reload(app),
        BACK => window::run(app, "history.back()"),
        FORWARD => window::run(app, "history.forward()"),
        _ => {}
    }
}
