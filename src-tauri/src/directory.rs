use crate::api::Result;
use reqwest::{Client, Url};
use serde_json::{json, Value};
use std::time::Duration;
const YM: &str = "https://api.music.yandex.net";
fn http() -> Result<Client> {
    Client::builder()
        .user_agent("Veyra/0.6 (overdoze.su)")
        .timeout(Duration::from_secs(16))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|_| "network".into())
}
async fn read(request: reqwest::RequestBuilder, limit: usize) -> Result<Vec<u8>> {
    let mut r = request.send().await.map_err(|_| "network")?;
    match r.status().as_u16() {
        200 => (),
        451 => return Err("region".into()),
        401 | 403 => return Err("private".into()),
        429 => return Err("rate".into()),
        _ => return Err("unavailable".into()),
    }
    let mut bytes = vec![];
    while let Some(chunk) = r.chunk().await.map_err(|_| "network")? {
        if bytes.len() + chunk.len() > limit {
            return Err("size".into());
        }
        bytes.extend(chunk);
    }
    Ok(bytes)
}
async fn fetch(request: reqwest::RequestBuilder) -> Result<Value> {
    let v: Value =
        serde_json::from_slice(&read(request, 16_000_000).await?).map_err(|_| "format")?;
    if v.get("error").is_some() {
        return Err("unavailable".into());
    }
    Ok(v.get("result").cloned().unwrap_or(v))
}
fn ym_path(link: &str) -> Result<String> {
    let u = Url::parse(link.trim()).map_err(|_| "link")?;
    if !matches!(
        u.host_str(),
        Some(
            "music.yandex.ru"
                | "music.yandex.com"
                | "music.yandex.kz"
                | "music.yandex.by"
                | "music.yandex.uz"
        )
    ) || u.scheme() != "https"
        || !u.username().is_empty()
        || u.password().is_some()
        || u.port().is_some()
    {
        return Err("link".into());
    }
    let parts: Vec<_> = u.path().trim_matches('/').split('/').collect();
    let valid = |s: &str| {
        !s.is_empty()
            && s.len() <= 100
            && s != "."
            && s != ".."
            && s.bytes()
                .all(|c| c.is_ascii_alphanumeric() || b"._-".contains(&c))
    };
    match parts.as_slice() {
        ["users", who, "playlists", id]
            if valid(who) && valid(id) && id.bytes().all(|c| c.is_ascii_digit()) =>
        {
            Ok(format!("/users/{who}/playlists/{id}"))
        }
        ["playlists", id] if valid(id) => Ok(format!("/playlist/{id}")),
        _ => Err("link".into()),
    }
}
fn string(v: &Value) -> String {
    v.as_str()
        .map(str::to_string)
        .or_else(|| v.as_u64().map(|i| i.to_string()))
        .unwrap_or_default()
}
fn song(t: &Value) -> Value {
    let artists = t["artists"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|v| v["name"].as_str())
                .collect::<Vec<_>>()
                .join(", ")
        })
        .unwrap_or_default();
    json!({"title":string(&t["title"]),"artist":artists,"duration":t["durationMs"].as_f64().unwrap_or(0.)/1000.})
}
fn list_item(p: &Value) -> Option<Value> {
    let who = string(&p["owner"]["uid"]);
    let id = string(&p["kind"]);
    let uuid = string(&p["playlistUuid"]);
    let link = if !uuid.is_empty() {
        format!("https://music.yandex.ru/playlists/{uuid}")
    } else {
        format!("https://music.yandex.ru/users/{who}/playlists/{id}")
    };
    ym_path(&link).ok()?;
    let image = p["cover"]["uri"]
        .as_str()
        .or_else(|| p["ogImage"].as_str())
        .unwrap_or("")
        .replace("%%", "200x200");
    Some(
        json!({"link":link,"title":p["title"],"artist":p["owner"]["name"],"amount":p["trackCount"],"image":image}),
    )
}
#[cfg_attr(feature = "native", tauri::command)]
pub async fn directory(kind: String, query: String, artist: String) -> Result<Value> {
    if query.is_empty() || query.len() > 1200 || artist.len() > 600 {
        return Err("format".into());
    }
    let c = http()?;
    match kind.as_str() {
        "lyrics" => {
            let mut pairs = vec![(artist.trim(), query.trim())];
            if let Some((a, t)) = [" — ", " – ", " - "]
                .iter()
                .find_map(|sep| query.split_once(sep))
            {
                pairs.push((a.trim(), t.trim()));
            }
            for (artist, title) in pairs {
                if let Ok(v) = fetch(
                    c.get("https://lrclib.net/api/get")
                        .query(&[("track_name", title), ("artist_name", artist)]),
                )
                .await
                {
                    if v["plainLyrics"].is_string() || v["syncedLyrics"].is_string() {
                        return Ok(json!({"synced":v["syncedLyrics"],"plain":v["plainLyrics"]}));
                    }
                }
            }
            Err("unavailable".into())
        }
        "fragment" => {
            let key = std::env::var("VEYRA_MUSIXMATCH_KEY")
                .ok()
                .filter(|v| !v.is_empty())
                .ok_or("local")?;
            let page = artist.parse::<u32>().unwrap_or(1).clamp(1, 1000);
            let response = fetch(
                c.get("https://api.musixmatch.com/ws/1.1/track.search")
                    .query(&[
                        ("apikey", key.as_str()),
                        ("q_lyrics", query.as_str()),
                        ("page", &page.to_string()),
                        ("page_size", "10"),
                    ]),
            )
            .await?;
            Ok(Value::Array(response["message"]["body"]["track_list"].as_array().ok_or("unavailable")?.iter().filter_map(|v|{
            let song=&v["track"]; Some(json!({"artist":song["artist_name"].as_str()?,"title":song["track_name"].as_str()?}))
            }).collect()))
        }
        "lists" => {
            let data = fetch(c.get(format!("{YM}/search")).query(&[
                ("type", "playlist"),
                ("text", &query),
                ("page", "0"),
            ]))
            .await?;
            Ok(Value::Array(
                data["playlists"]["results"]
                    .as_array()
                    .ok_or("unavailable")?
                    .iter()
                    .filter_map(list_item)
                    .take(18)
                    .collect(),
            ))
        }
        "import" => {
            let link = ym_path(&query)?;
            let data = fetch(c.get(format!("{YM}{link}"))).await?;
            let rows = data["tracks"].as_array().ok_or("unavailable")?;
            if rows.len() > 3000 {
                return Err("size".into());
            }
            let mut songs = Vec::new();
            for batch in rows.chunks(80) {
                let mut tracks = std::collections::HashMap::new();
                let missing: Vec<_> = batch
                    .iter()
                    .filter(|r| !r["track"]["title"].is_string() && !r["title"].is_string())
                    .map(|r| string(&r["id"]))
                    .filter(|id| !id.is_empty())
                    .collect();
                if !missing.is_empty() {
                    if let Ok(Value::Array(list)) = fetch(
                        c.post(format!("{YM}/tracks"))
                            .form(&[("track-ids", missing.join(","))]),
                    )
                    .await
                    {
                        for t in list {
                            tracks.insert(string(&t["id"]), t);
                        }
                    }
                }
                for row in batch {
                    let track = tracks
                        .get(&string(&row["id"]))
                        .or_else(|| row.get("track"))
                        .unwrap_or(row);
                    songs.push(song(track));
                }
            }
            Ok(json!({"title":data["title"],"total":data["trackCount"],"rows":songs}))
        }
        _ => Err("format".into()),
    }
}
#[cfg(feature = "native")]
#[tauri::command]
pub async fn playlist_image(image: String) -> Result<tauri::ipc::Response> {
    let url = Url::parse(&format!("https://{}", image.trim_start_matches("https://")))
        .map_err(|_| "image")?;
    if url.host_str() != Some("avatars.yandex.net")
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || image.len() > 1000
    {
        return Err("image".into());
    }
    let bytes = read(http()?.get(url), 1_500_000).await?;
    if !(bytes.starts_with(&[255, 216, 255])
        || bytes.starts_with(b"\x89PNG")
        || bytes.get(8..12) == Some(b"WEBP"))
    {
        return Err("image".into());
    }
    Ok(tauri::ipc::Response::new(bytes))
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn playlist_links() {
        assert_eq!(
            ym_path("https://music.yandex.ru/users/band/playlists/123?x=2").unwrap(),
            "/users/band/playlists/123"
        );
        assert_eq!(
            ym_path("https://music.yandex.ru/playlists/aa-bb").unwrap(),
            "/playlist/aa-bb"
        );
        assert!(ym_path("https://other.ru/users/band/playlists/123").is_err());
    }
    #[test]
    fn metadata() {
        assert_eq!(
            song(&json!({"artists":[{"name":"A"}],"title":"B","durationMs":85000}))["duration"],
            85.0
        );
        assert_eq!(
            list_item(&json!({"kind":1,"owner":{"uid":23}})).unwrap()["link"],
            "https://music.yandex.ru/users/23/playlists/1"
        );
    }
}
