//! Only opaque handles cross IPC. Playlists and segments live in memory.
use crate::api::{MusicProvider, Result, SoundCloud};
use regex::Regex;
use reqwest::Url;
use std::{
    collections::BTreeMap,
    sync::{LazyLock, Mutex},
};
pub struct Stream(Url);
pub fn choose(data: &serde_json::Value) -> Result<Stream> {
    ["hls_aac_160_url", "hls_mp3_128_url"]
        .into_iter()
        .find_map(|k| Url::parse(data[k].as_str()?).ok())
        .map(Stream)
        .ok_or("Нет доступного полного HLS-потока".into())
}
#[derive(Default)]
struct Handles {
    next: u64,
    urls: BTreeMap<u64, Url>,
}
impl Handles {
    fn put(&mut self, url: Url) -> String {
        self.next += 1;
        self.urls.insert(self.next, url);
        if self.urls.len() > 6000 {
            self.urls.pop_first();
        }
        format!("https://media.invalid/{}", self.next)
    }
    fn rewrite(&mut self, base: &Url, playlist: &str) -> Result<Vec<u8>> {
        static URI: LazyLock<Regex> = LazyLock::new(|| Regex::new("URI=\"([^\"]+)\"").unwrap());
        let mut out = String::new();
        for line in playlist.lines().map(str::trim) {
            if line.starts_with('#') {
                out.push_str(&URI.replace_all(line, |c: &regex::Captures| {
                    format!(
                        "URI=\"{}\"",
                        base.join(&c[1]).map(|u| self.put(u)).unwrap_or_default()
                    )
                }));
            } else if !line.is_empty() {
                out.push_str(&self.put(base.join(line).map_err(|_| "Ошибка HLS")?));
            }
            out.push('\n')
        }
        Ok(out.into_bytes())
    }
}
#[derive(Default)]
pub struct Media(Mutex<Handles>);
impl Media {
    pub async fn start(&self, sc: &SoundCloud, key: &str) -> Result<String> {
        let Stream(url) = sc.stream_url(key).await?;
        Ok(self.0.lock().map_err(|_| "Ошибка плеера")?.put(url))
    }
    pub async fn read(
        &self,
        sc: &SoundCloud,
        id: u64,
        range: Option<(u64, u64)>,
    ) -> Result<Vec<u8>> {
        let url = self
            .0
            .lock()
            .map_err(|_| "Ошибка плеера")?
            .urls
            .get(&id)
            .cloned()
            .ok_or("Истёк срок потока")?;
        let (base, data) = sc.bytes(url, range).await?;
        if data.starts_with(b"#EXTM3U") {
            return self
                .0
                .lock()
                .map_err(|_| "Ошибка плеера")?
                .rewrite(&base, std::str::from_utf8(&data).map_err(|_| "Ошибка HLS")?);
        }
        Ok(data)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn no_preview() {
        assert!(choose(&serde_json::json!({"preview_mp3_128_url":"https://x"})).is_err());
    }
    #[test]
    fn localize() {
        let mut h = Handles::default();
        let text = h
            .rewrite(
                &Url::parse("https://foo.sndcdn.com/a/playlist").unwrap(),
                "#EXTM3U\n#EXT-X-MAP:URI=\"init\"\n../segment?x=1",
            )
            .unwrap();
        assert_eq!(
            String::from_utf8(text).unwrap(),
            "#EXTM3U\n#EXT-X-MAP:URI=\"https://media.invalid/1\"\nhttps://media.invalid/2\n"
        );
        assert_eq!(h.urls[&2].path(), "/segment")
    }
}
