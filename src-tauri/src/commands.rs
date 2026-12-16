use crate::{
    api::{Item, Result, SoundCloud},
    player::Media,
};
use tauri::State;

#[tauri::command]
pub async fn sc_configured(sc: State<'_, SoundCloud>) -> Result<bool> {
    let (Ok(id), Ok(secret)) = (
        std::env::var("SONA_SC_CLIENT_ID"),
        std::env::var("SONA_SC_CLIENT_SECRET"),
    ) else {
        return Ok(false);
    };
    sc.connect(id, secret).await
}
#[tauri::command]
pub async fn sc_browse(
    sc: State<'_, SoundCloud>,
    kind: String,
    q: String,
    offset: usize,
) -> Result<Vec<Item>> {
    sc.browse(&kind, &q, offset).await
}
#[tauri::command]
pub async fn sc_stream(
    sc: State<'_, SoundCloud>,
    media: State<'_, Media>,
    key: String,
) -> Result<String> {
    media.start(&sc, &key).await
}
#[tauri::command]
pub async fn sc_media(
    sc: State<'_, SoundCloud>,
    media: State<'_, Media>,
    id: u64,
    range: Option<(u64, u64)>,
) -> Result<tauri::ipc::Response> {
    media
        .read(&sc, id, range)
        .await
        .map(tauri::ipc::Response::new)
}
#[tauri::command]
pub async fn sc_artwork(
    sc: State<'_, SoundCloud>,
    cache: State<'_, crate::cache::Covers>,
    path: String,
    hint: Option<String>,
    online: bool,
) -> Result<tauri::ipc::Response> {
    let hint = hint.as_deref().unwrap_or("");
    if let Some(data) = cache.read(&path, hint, !online) {
        return Ok(tauri::ipc::Response::new(data));
    }
    if !online {
        return Err("Нет обложки в кэше".into());
    }
    let _slot = cache.slots.acquire().await.map_err(|_| "Закрыто")?;
    match sc.artwork(&path, Some(hint)).await {
        Ok(data) => {
            cache.put(&path, hint, &data);
            Ok(tauri::ipc::Response::new(data))
        }
        Err(e) => cache
            .read(&path, hint, true)
            .map(tauri::ipc::Response::new)
            .ok_or(e),
    }
}
#[tauri::command]
pub async fn sc_details(sc: State<'_, SoundCloud>, path: String) -> Result<crate::api::Details> {
    sc.details(&path).await
}
#[tauri::command]
pub async fn sc_share(sc: State<'_, SoundCloud>, url: String) -> Result<String> {
    sc.share(&url).await
}
