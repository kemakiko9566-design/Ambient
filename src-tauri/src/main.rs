#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod system_audio;
use tauri::Manager;

fn main() {
    if std::env::args().any(|argument| argument == "--inspect-audio") {
        match system_audio::inspect() {
            Ok(snapshot) => println!("{}", serde_json::to_string(&snapshot).expect("Serialize audio sessions")),
            Err(error) => { eprintln!("{error}"); std::process::exit(1); }
        }
        return;
    }
    tauri::Builder::default()
        .manage(system_audio::MixerState::default())
        .invoke_handler(tauri::generate_handler![system_audio::list_audio_sessions, system_audio::set_audio_session, system_audio::solo_audio_session, system_audio::restore_audio_sessions])
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_persisted_scope::init())
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                system_audio::restore_on_exit(&window.state::<system_audio::MixerState>());
            }
        })
        .run(tauri::generate_context!())
        .expect("Unable to start Ambient");
}
