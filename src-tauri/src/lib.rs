pub mod api;
pub mod cache;
#[cfg(feature = "native")]
mod commands;
pub mod db;
pub mod directory;
#[cfg(feature = "native")]
mod discord;
#[cfg(all(target_os = "android", not(feature = "native")))]
mod mobile;
pub mod network;
pub mod player;
#[cfg(feature = "native")]
mod session;
pub mod wave;

#[cfg(feature = "native")]
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    use std::sync::Mutex;
    use tauri::{Manager, State};
    type Store = Mutex<db::Database>;

    #[tauri::command]
    fn read_ui(store: State<'_, Store>) -> Result<Option<String>, String> {
        store
            .lock()
            .map_err(|_| "storage")?
            .load()
            .map_err(|e| e.to_string())
    }

    #[tauri::command]
    fn save_ui(store: State<'_, Store>, value: String) -> Result<(), String> {
        store
            .lock()
            .map_err(|_| "storage")?
            .save(&value)
            .map_err(|e| e.to_string())
    }

    tauri::Builder::default()
        .manage(api::SoundCloud::new().expect("HTTP client"))
        .manage(player::Media::default())
        .setup(|app| {
            #[cfg(target_os = "ios")]
            unsafe {
                extern "C" {
                    fn veyra_audio_setup();
                }
                veyra_audio_setup();
            }
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(cache::Covers::open(dir.join("artwork.sqlite3")));
            app.manage(Mutex::new(db::Database::open(dir.join("sona.sqlite3"))?));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            read_ui,
            session::saved_login,
            discord::discord_presence,
            directory::directory,
            directory::playlist_image,
            save_ui,
            commands::sc_configured,
            commands::sc_browse,
            commands::sc_stream,
            commands::sc_artwork,
            commands::sc_details,
            network::sona_account,
            network::external,
            network::apple_search,
            commands::sc_share,
            commands::sc_media
        ])
        .run(tauri::generate_context!())
        .expect("Не удалось запустить Veyra");
}
