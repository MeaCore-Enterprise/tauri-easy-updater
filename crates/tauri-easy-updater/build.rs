const COMMANDS: &[&str] = &[
    "check_update",
    "download_update",
    "cancel_download",
    "install_update",
    "open_url",
    "get_platform",
];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).build();
}
