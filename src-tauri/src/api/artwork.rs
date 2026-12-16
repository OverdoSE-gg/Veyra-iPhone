//! Images are fetched by Rust. Public search only supplies permalinks, so resolve
//! the exact item via SoundCloud oEmbed, falling back to its Open Graph metadata.
use super::{allowed, parse::valid_path, Result, SoundCloud};
use regex::Regex;
use reqwest::Url;
use serde_json::Value;
use std::sync::LazyLock;

pub(super) fn cdn(raw: &str) -> Option<Url> {
    let url = Url::parse(raw).ok()?;
    (allowed(&url)
        && matches!(
            url.host_str()?,
            "i1.sndcdn.com" | "i2.sndcdn.com" | "i3.sndcdn.com" | "i4.sndcdn.com"
        )
        && url.as_str().len() < 2048)
        .then_some(url)
}

pub(super) fn open_graph(html: &str) -> Option<Url> {
    static META: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"(?i)<meta\s+[^>]*(?:property|name)=["']og:image["'][^>]*>"#).unwrap()
    });
    static CONTENT: LazyLock<Regex> =
        LazyLock::new(|| Regex::new(r#"(?i)content=["']([^"']+)["']"#).unwrap());
    let tag = META.find(html)?.as_str();
    let raw = CONTENT.captures(tag)?.get(1)?.as_str();
    cdn(&html_escape::decode_html_entities(raw))
}

fn full_size(mut url: Url) -> Url {
    if let Some((name, ext)) = url.path().rsplit_once("-large.") {
        let path = format!("{name}-t500x500.{ext}");
        url.set_path(&path);
    }
    url
}

fn image(data: &[u8]) -> bool {
    data.starts_with(&[0xff, 0xd8, 0xff])
        || data.starts_with(b"\x89PNG\r\n\x1a\n")
        || (data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WEBP"))
}

impl SoundCloud {
    async fn artwork_bytes(&self, url: Url) -> Result<Vec<u8>> {
        let (final_url, data) = self.bytes(url, None).await?;
        if cdn(final_url.as_str()).is_none() || data.len() > 2 * 1024 * 1024 || !image(&data) {
            return Err("Неизвестный формат обложки".into());
        }
        Ok(data)
    }
    async fn image_variants(&self, url: Url) -> Result<Vec<u8>> {
        let large = full_size(url.clone());
        if large != url {
            match self.artwork_bytes(large).await {
                Ok(bytes) => return Ok(bytes),
                Err(e) if e.contains("(429)") => return Err(e),
                _ => {}
            }
        }
        self.artwork_bytes(url).await
    }
    pub async fn artwork(&self, path: &str, hint: Option<&str>) -> Result<Vec<u8>> {
        if !["tracks", "users", "playlists"]
            .into_iter()
            .any(|kind| valid_path(path, kind))
        {
            return Err("Некорректная ссылка на запись".into());
        }
        if let Some(url) = hint.and_then(cdn) {
            match self.image_variants(url).await {
                Ok(data) => return Ok(data),
                Err(e) if e.contains("(429)") => return Err(e),
                _ => {}
            }
        }
        let page =
            Url::parse(&format!("https://soundcloud.com{path}")).map_err(|_| "Нет ссылки")?;
        let mut meta = Url::parse("https://soundcloud.com/oembed").unwrap();
        meta.query_pairs_mut()
            .append_pair("format", "json")
            .append_pair("url", page.as_str());
        let thumb = match self.bytes(meta, None).await {
            Ok((_, bytes)) => serde_json::from_slice::<Value>(&bytes)
                .ok()
                .and_then(|v| v["thumbnail_url"].as_str().and_then(cdn)),
            Err(e) if e.contains("(429)") => return Err(e),
            _ => None,
        };
        let source = match thumb {
            Some(url) => url,
            None => {
                let (_, body) = self.bytes(page, None).await?;
                open_graph(&String::from_utf8_lossy(&body)).ok_or("Нет обложки")?
            }
        };
        self.image_variants(source).await
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn metadata_and_variants() {
        let url = open_graph(
            r#"<meta content="https://i1.sndcdn.com/artworks-123-large.jpg" property="og:image">"#,
        )
        .unwrap();
        assert_eq!(
            full_size(url).as_str(),
            "https://i1.sndcdn.com/artworks-123-t500x500.jpg"
        );
        assert!(
            open_graph(r#"<meta property="og:image" content="https://example.com/x">"#).is_none()
        );
        assert!(cdn("https://i1.sndcdn.com.example.com/cover.jpg").is_none());
        assert!(!image(b"<html>"));
    }
    #[tokio::test]
    #[ignore = "SoundCloud live cover"]
    async fn live_cover() {
        let sc = SoundCloud::new().unwrap();
        let path = "/myabandonedhome/snowfall-w-oneheart";
        let data = sc.artwork(path, None).await.unwrap();
        let direct = sc.browse("track", path, 0).await.unwrap();
        let url = direct[0].artwork.as_deref().unwrap();
        assert_eq!(data, sc.artwork(path, Some(url)).await.unwrap());
        assert!(data.len() > 1000);
    }
}
