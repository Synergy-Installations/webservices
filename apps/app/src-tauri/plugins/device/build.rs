fn main() {
    // No commands for web pages: only the app's own Rust code may call this.
    tauri_plugin::Builder::new(&[])
        .android_path("android")
        .ios_path("ios")
        .build();
}
