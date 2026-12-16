use super::{parse::valid_path, Result, SoundCloud};
use reqwest::{header::LOCATION, Url};

const FALLBACK: &str = "Вставьте полную ссылку на открытый трек или плейлист SoundCloud";

fn validate(url: &Url) -> Result<Option<String>> {
    if url.scheme() != "https"
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(FALLBACK.into());
    }
    let path = url.path().trim_end_matches('/');
    match url.host_str() {
        Some("on.soundcloud.com") if valid_path(path, "users") => Ok(None),
        Some("soundcloud.com" | "www.soundcloud.com" | "m.soundcloud.com")
            if valid_path(path, "playlists") || valid_path(path, "tracks") =>
        {
            Ok(Some(path.to_owned()))
        }
        _ => Err(FALLBACK.into()),
    }
}

impl SoundCloud {
    pub async fn share(&self, input: &str) -> Result<String> {
        let mut url = Url::parse(input.trim()).map_err(|_| FALLBACK)?;
        for _ in 0..3 {
            if let Some(path) = validate(&url)? {
                return Ok(path);
            }
            url.set_query(None);
            url.set_fragment(None);
            let client = self.client.lock().await.clone();
            let response = client
                .get(url.clone())
                .send()
                .await
                .map_err(super::offline)?;
            if !response.status().is_redirection() {
                return Err(FALLBACK.into());
            }
            let location = response
                .headers()
                .get(LOCATION)
                .and_then(|h| h.to_str().ok())
                .ok_or(FALLBACK)?;
            url = url.join(location).map_err(|_| FALLBACK)?;
        }
        validate(&url)?.ok_or_else(|| FALLBACK.into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn public_tracks_playlists_and_short_links() {
        let check = |s: &str| validate(&Url::parse(s).unwrap());
        assert_eq!(check("https://on.soundcloud.com/Xyz2"), Ok(None));
        assert_eq!(
            check("https://m.soundcloud.com/me/sets/june/?si=q")
                .unwrap()
                .as_deref(),
            Some("/me/sets/june")
        );
        for s in [
            "https://example.org/foo",
            "https://soundcloud.com/artist/sets/abc/private",
            "http://on.soundcloud.com/1",
            "https://soundcloud.com/m/sets/mine/s-private",
        ] {
            assert!(check(s).is_err());
        }
    }
}
