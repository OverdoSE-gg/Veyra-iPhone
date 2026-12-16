//! The public page supplies per-track metadata even in widget mode.
use super::{parse::valid_path, Result, SoundCloud};
use reqwest::Url;
use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Deserialize)]
struct Row {
    hydratable: String,
    data: Value,
}
pub(super) fn public_object(html: &str, kind: &str) -> Option<Value> {
    let json = html
        .split_once("window.__sc_hydration")?
        .1
        .split_once('=')?
        .1;
    let mut stream = serde_json::Deserializer::from_str(json);
    Vec::<Row>::deserialize(&mut stream)
        .ok()?
        .into_iter()
        .find(|v| v.hydratable == kind)
        .map(|v| v.data)
}
#[derive(Default, Serialize)]
pub struct Details {
    pub album: bool,
    pub playlist_key: Option<String>,
    pub ids: Vec<Option<u64>>,
    pub blocked: Vec<u64>,
    pub samples: Vec<u8>,
    pub plays: u64,
    pub title: String,
    pub count: usize,
    pub genre: String,
    pub artist: String,
    pub duration: f64,
    pub isrc: String,
}
fn waveform(v: &Value) -> Vec<u8> {
    let Some(raw) = v["samples"]
        .as_array()
        .filter(|v| !v.is_empty() && v.len() < 100_000)
    else {
        return vec![];
    };
    let height = v["height"].as_f64().unwrap_or(140.).max(1.);
    raw.chunks(raw.len().div_ceil(4096))
        .map(|chunk| {
            let peak = (chunk
                .iter()
                .filter_map(Value::as_f64)
                .map(|v| v.max(0.).powi(2))
                .sum::<f64>()
                / chunk.len() as f64)
                .sqrt();
            (peak / height * 100.).clamp(0., 100.) as u8
        })
        .collect()
}
fn playlist_ids(v: &Value) -> (Vec<Option<u64>>, Vec<u64>) {
    let mut blocked = vec![];
    let ids = v["tracks"]
        .as_array()
        .into_iter()
        .flatten()
        .take(3000)
        .map(|r| {
            let id = r["id"].as_u64()?;
            if r["sharing"] == "private"
                || r["streamable"] == false
                || matches!(r["access"].as_str(), Some("blocked" | "preview"))
                || matches!(r["policy"].as_str(), Some("BLOCK" | "SNIP"))
            {
                blocked.push(id);
                return None;
            }
            Some(id)
        })
        .collect();
    (ids, blocked)
}
impl SoundCloud {
    pub async fn details(&self, path: &str) -> Result<Details> {
        let playlist = valid_path(path, "playlists");
        if !playlist && !valid_path(path, "tracks") {
            return Err("Нужна ссылка на трек или плейлист".into());
        }
        let page =
            Url::parse(&format!("https://soundcloud.com{path}")).map_err(|_| "Нет ссылки")?;
        let (_, bytes) = self.bytes(page, None).await?;
        let v = public_object(
            &String::from_utf8_lossy(&bytes),
            if playlist { "playlist" } else { "sound" },
        )
        .ok_or("Нет метаданных")?;
        let text = |s: &Value| {
            s.as_str()
                .unwrap_or("")
                .chars()
                .take(160)
                .collect::<String>()
        };
        let (ids, blocked) = playlist_ids(&v);
        let mut out = Details {
            ids,
            blocked,
            playlist_key: if playlist {
                v["id"]
                    .as_u64()
                    .map(|id| format!("soundcloud:playlists:{id}"))
            } else {
                None
            },
            title: text(&v["title"]),
            plays: v["playback_count"].as_u64().unwrap_or(0),
            count: v["track_count"].as_u64().unwrap_or(0) as usize,
            genre: text(&v["genre"]),
            artist: text(&v["user"]["username"]),
            duration: v["duration"].as_f64().unwrap_or(0.) / 1000.,
            isrc: text(&v["publisher_metadata"]["isrc"]),
            album: v["is_album"] == true || v["set_type"] == "album",
            samples: vec![],
        };
        if !playlist {
            if let Some(mut url) = v["waveform_url"]
                .as_str()
                .and_then(|s| Url::parse(s).ok())
                .filter(|url| {
                    url.host_str() == Some("wave.sndcdn.com")
                        && (url.path().ends_with(".json") || url.path().ends_with(".png"))
                })
            {
                if url.path().ends_with(".png") {
                    let path = format!("{}.json", url.path().trim_end_matches(".png"));
                    url.set_path(&path);
                }
                if let Ok((_, body)) = self.bytes(url, None).await {
                    if let Ok(json) = serde_json::from_slice(&body) {
                        out.samples = waveform(&json)
                    }
                }
            }
        }
        Ok(out)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn shape() {
        assert_eq!(
            waveform(&serde_json::json!({"samples":[0,50,200],"height":100})),
            [0, 50, 100]
        );
        assert!(waveform(&Value::Null).is_empty());
        let loud: Vec<_> = (0..8192)
            .map(|n| if n % 2 == 0 { 100 } else { 0 })
            .collect();
        let reduced = waveform(&serde_json::json!({"samples":loud,"height":100}));
        assert_eq!(reduced.len(), 4096);
        assert_eq!(reduced[42], 70);
    }
    #[tokio::test]
    #[ignore = "public SoundCloud"]
    async fn live() {
        let sc = SoundCloud::new().unwrap();
        let a = sc
            .details("/myabandonedhome/snowfall-w-oneheart")
            .await
            .unwrap();
        println!("wave {} plays {}", a.samples.len(), a.plays);
        assert!(!a.samples.is_empty());
        let b = sc.details("/odesza/sets/a-moment-apart-1").await.unwrap();
        assert_eq!(b.count, 16);
    }
}

#[test]
fn preserve_stub_order_and_skip_restricted() {
    let v = serde_json::json!({"tracks":[{"id":23},{"id":7,"policy":"SNIP"},{"id":12,"access":"blocked"},{"id":8,"policy":"MONETIZE"}]});
    assert_eq!(
        playlist_ids(&v),
        (vec![Some(23), None, None, Some(8)], vec![7, 12])
    );
}
