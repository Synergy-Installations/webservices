fn main() {
    // Every command is named here, so a page may only call what a capability grants.
    let manifest = tauri_build::AppManifest::new().commands(&[
        "login_start",
        "login_take",
        "push_state",
        "push_register",
        "file_open",
        "file_save",
        "file_share",
        "badge_set",
        "notice_show",
    ]);
    // Debug builds may point the app at another address (see src/address.rs).
    println!("cargo:rerun-if-env-changed=TAURI_SYNERGIE_URL");
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("Tauri-Bau fehlgeschlagen");
}
