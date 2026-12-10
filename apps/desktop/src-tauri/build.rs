fn main() {
    // Declaring app commands makes each one need an explicit permission in a capability file,
    // so only the host window (capabilities/host.json) can reach the secure store.
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "secure_store_get",
            "secure_store_set",
            "secure_store_delete",
        ]),
    ))
    .expect("failed to run tauri-build");
}
