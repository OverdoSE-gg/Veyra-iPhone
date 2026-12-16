//! Two transports: public SoundCloud pages + embedded player, or registered OAuth application.
use crate::player::Stream;
use reqwest::{redirect::Policy, Client, Url};
use serde::Serialize;
use serde_json::Value;
use std::time::{Duration, Instant};
use tokio::sync::Mutex;

mod artwork;
mod details;
mod share;
pub use details::Details;
mod parse;
use parse::{api_items, public_items, valid_path, valid_urn};
pub type Result<T> = std::result::Result<T, String>;

#[derive(Clone, Debug, Serialize)]
pub struct Item {
    pub key: String,
    pub path: String,
    pub title: String,
    pub artist: String,
    pub genre: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub artwork: Option<String>,
    pub duration: f64,
    pub plays: u64,
}
pub(crate) trait MusicProvider: Send + Sync {
    async fn search(&self, query: &str, kind: &str, offset: usize) -> Result<Vec<Item>>;
    async fn track(&self, key: &str) -> Result<Item>;
    async fn related(&self, key: &str) -> Result<Vec<Item>>;
    async fn user_tracks(&self, key: &str) -> Result<Vec<Item>>;
    async fn playlist(&self, key: &str) -> Result<Vec<Item>>;
    async fn stream_url(&self, key: &str) -> Result<Stream>;
    // No documented official charts endpoint. Use a clearly labelled selection.
    async fn trending(&self, genre: &str) -> Result<Vec<Item>> {
        self.search(genre, "tracks", 0).await
    }
}
pub struct SoundCloud {
    client: Mutex<Client>,
    auth: Mutex<Option<Auth>>,
}
struct Auth {
    id: String,
    secret: String,
    token: String,
    refresh: Option<String>,
    until: Instant,
}
fn offline(_: reqwest::Error) -> String {
    "SoundCloud не отвечает. Проверьте подключение.".into()
}
fn status(code: u16) -> String {
    match code {
        401 => "SoundCloud отклонил авторизацию",
        403 => "Доступ к записи ограничен",
        404 => "Запись не найдена",
        429 => "Слишком много запросов. Попробуйте позже",
        _ => "Ошибка ответа SoundCloud",
    }
    .to_owned()
        + &format!(" ({code})")
}
impl Auth {
    async fn renew(&mut self, client: &Client) -> Result<()> {
        if !self.token.is_empty() && Instant::now() < self.until {
            return Ok(());
        }
        let mut form = vec![("grant_type", "client_credentials")];
        if let Some(refresh) = &self.refresh {
            form = vec![("grant_type", "refresh_token"), ("refresh_token", refresh)]
        }
        let res = client
            .post("https://secure.soundcloud.com/oauth/token")
            .basic_auth(&self.id, Some(&self.secret))
            .form(&form)
            .send()
            .await
            .map_err(offline)?;
        if !res.status().is_success() {
            return Err(status(res.status().as_u16()));
        }
        let json: Value = res.json().await.map_err(offline)?;
        self.token = json["access_token"]
            .as_str()
            .ok_or("Нет токена приложения")?
            .to_owned();
        self.refresh = json["refresh_token"].as_str().map(String::from);
        self.until = Instant::now()
            + Duration::from_secs(
                json["expires_in"].as_u64().unwrap_or(3600).clamp(60, 86400) - 45,
            );
        Ok(())
    }
}
fn allowed(url: &Url) -> bool {
    url.scheme() == "https"
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none()
        && url.host_str().is_some_and(|h| {
            h == "soundcloud.com" || h == "api.soundcloud.com" || h.ends_with(".sndcdn.com")
        })
}
impl SoundCloud {
    fn http() -> Result<Client> {
        Client::builder()
            .redirect(Policy::none())
            .timeout(Duration::from_secs(15))
            .connect_timeout(Duration::from_secs(6))
            .pool_idle_timeout(Duration::from_secs(10))
            .user_agent(concat!("Veyra/", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(offline)
    }
    pub fn new() -> Result<Self> {
        Ok(Self {
            client: Mutex::new(Self::http()?),
            auth: Mutex::new(None),
        })
    }
    pub async fn connect(&self, id: String, secret: String) -> Result<bool> {
        if id.is_empty() && secret.is_empty() {
            *self.auth.lock().await = None;
            return Ok(false);
        }
        if id.is_empty() || secret.is_empty() {
            return Err("Заполните оба поля".into());
        }
        let mut auth = Auth {
            id,
            secret,
            token: String::new(),
            refresh: None,
            until: Instant::now(),
        };
        let client = self.client.lock().await.clone();
        auth.renew(&client).await?;
        *self.auth.lock().await = Some(auth);
        Ok(true)
    }
    // Redirects are checked hop by hop. No OAuth header ever goes to the CDN.
    pub(crate) async fn bytes(
        &self,
        mut url: Url,
        range: Option<(u64, u64)>,
    ) -> Result<(Url, Vec<u8>)> {
        let mut renewed = false;
        let mut waited = false;
        let mut retried = false;
        for _ in 0..7 {
            if !allowed(&url) {
                return Err("Недопустимый адрес потока".into());
            }
            let api = url.host_str() == Some("api.soundcloud.com");
            let client = self.client.lock().await.clone();
            let mut request = client.get(url.clone());
            if api {
                let mut guard = self.auth.lock().await;
                let auth = guard.as_mut().ok_or("Сервис временно недоступен")?;
                auth.renew(&client).await?;
                request = request.header("Authorization", format!("OAuth {}", auth.token));
            }
            if let Some((start, end)) = range {
                if end > start {
                    request = request.header("Range", format!("bytes={start}-{}", end - 1))
                }
            }
            let mut res = match request.send().await {
                Err(e) if !retried && (e.is_timeout() || e.is_connect() || e.is_request()) => {
                    retried = true;
                    tokio::time::sleep(Duration::from_millis(380)).await;
                    // Re-read the Windows proxy and discard idle sockets from the old network.
                    let next = Self::http()?;
                    *self.client.lock().await = next;
                    continue;
                }
                other => other.map_err(offline)?,
            };
            if !retried && matches!(res.status().as_u16(), 502 | 503 | 504) {
                retried = true;
                tokio::time::sleep(Duration::from_millis(600)).await;
                continue;
            }
            let code = res.status().as_u16();
            if res.status().is_redirection() {
                let loc = res
                    .headers()
                    .get("Location")
                    .and_then(|h| h.to_str().ok())
                    .ok_or("Нет адреса потока")?;
                url = url.join(loc).map_err(|_| "Некорректный адрес")?;
                continue;
            }
            if code == 401 && api && !renewed {
                if let Some(auth) = self.auth.lock().await.as_mut() {
                    auth.token.clear()
                }
                renewed = true;
                continue;
            }
            if code == 429 && !waited {
                let delay = res
                    .headers()
                    .get("Retry-After")
                    .and_then(|s| s.to_str().ok()?.parse::<u64>().ok())
                    .unwrap_or(2);
                if delay > 10 {
                    return Err(status(429));
                }
                tokio::time::sleep(Duration::from_secs(delay.max(1))).await;
                waited = true;
                continue;
            }
            if !res.status().is_success() {
                return Err(status(code));
            }
            let mut body = Vec::new();
            while let Some(chunk) = res.chunk().await.map_err(offline)? {
                if body.len() + chunk.len() > 16 * 1024 * 1024 {
                    return Err("Слишком большой ответ".into());
                }
                body.extend_from_slice(&chunk);
            }
            return Ok((url, body));
        }
        Err("Слишком много перенаправлений".into())
    }
    async fn json(&self, path: &str, args: &[(&str, &str)]) -> Result<Value> {
        let url = Url::parse_with_params(&format!("https://api.soundcloud.com/{path}"), args)
            .map_err(|_| "Неверный запрос")?;
        let (_, data) = self.bytes(url, None).await?;
        serde_json::from_slice(&data).map_err(|_| "Не удалось прочитать ответ сервиса".into())
    }
    async fn web(&self, path: &str, kind: &str, q: Option<&str>) -> Result<Vec<Item>> {
        let mut url =
            Url::parse(&format!("https://soundcloud.com{path}")).map_err(|_| "Неверный путь")?;
        if let Some(query) = q {
            url.query_pairs_mut().append_pair("q", query);
            let encoded = url.query().unwrap_or_default().replace('+', "%20");
            url.set_query(Some(&encoded));
        }
        let (_, data) = self.bytes(url, None).await?;
        let html = String::from_utf8_lossy(&data);
        if !html.contains("<noscript") && !html.contains("<article") {
            return Err("Поиск временно недоступен. Попробуйте позже.".into());
        }
        if kind == "single" {
            if let Some(v) = details::public_object(&html, "sound") {
                let artist = v["user"]["username"]
                    .as_str()
                    .unwrap_or_default()
                    .to_owned();
                let mut tracks = api_items(&Value::Array(vec![v]), "tracks");
                for t in &mut tracks {
                    if !artist.is_empty() {
                        t.artist = artist.clone();
                    }
                }
                return Ok(tracks);
            }
        }
        if kind == "tracks" && valid_path(path, "playlists") {
            if let Some(v) = details::public_object(&html, "playlist") {
                let mut rows = api_items(&v["tracks"], "tracks");
                let mut known: std::collections::HashSet<_> =
                    rows.iter().map(|r| r.path.clone()).collect();
                for x in v["tracks"].as_array().into_iter().flatten() {
                    if x["sharing"] == "private"
                        || x["streamable"] == false
                        || matches!(x["policy"].as_str(), Some("BLOCK" | "SNIP"))
                        || matches!(x["access"].as_str(), Some("blocked" | "preview"))
                    {
                        if let Some(p) = x["permalink_url"]
                            .as_str()
                            .and_then(|s| s.strip_prefix("https://soundcloud.com"))
                        {
                            known.insert(p.to_owned());
                        }
                    }
                }
                rows.extend(
                    public_items(&html, kind)
                        .into_iter()
                        .filter(|r| known.insert(r.path.clone())),
                );
                return Ok(rows);
            }
        }
        Ok(public_items(&html, kind))
    }
    async fn collection(
        &self,
        key: &str,
        kind: &str,
        suffix: &str,
        public_suffix: &str,
    ) -> Result<Vec<Item>> {
        if valid_urn(key, kind) && self.auth.lock().await.is_some() {
            let mut tracks = Vec::new();
            let mut paths = std::collections::HashSet::new();
            let mut offset = 0;
            loop {
                let json = match self
                    .json(
                        &format!("{kind}/{key}/{suffix}"),
                        &[
                            ("limit", "100"),
                            ("linked_partitioning", "true"),
                            ("offset", &offset.to_string()),
                        ],
                    )
                    .await
                {
                    Ok(v) => v,
                    Err(_) if !tracks.is_empty() => break,
                    Err(e) => return Err(e),
                };
                let count = json
                    .get("collection")
                    .unwrap_or(&json)
                    .as_array()
                    .map_or(0, Vec::len);
                let before = tracks.len();
                tracks.extend(
                    api_items(&json, "tracks")
                        .into_iter()
                        .filter(|x| paths.insert(x.path.clone())),
                );
                if kind != "playlists"
                    || before == tracks.len()
                    || count < 100
                    || tracks.len() >= 3000
                {
                    break;
                }
                offset += count;
            }
            Ok(tracks)
        } else if valid_path(key, kind) {
            self.web(&format!("{key}{public_suffix}"), "tracks", None)
                .await
        } else {
            Err("Недоступный источник. Повторите поиск".into())
        }
    }
    pub async fn browse(&self, kind: &str, q: &str, offset: usize) -> Result<Vec<Item>> {
        let q = q.trim();
        if q.is_empty() || q.chars().count() > 240 {
            return Err("Введите от 1 до 240 символов".into());
        }
        match kind {
            "related" => self.related(q).await,
            "sets" if valid_path(q, "tracks") => {
                self.web(&format!("{q}/sets"), "playlists", None).await
            }
            "popular" if valid_path(q, "users") => {
                self.web(&format!("{q}/popular-tracks"), "tracks", None)
                    .await
            }
            "artistSets" if valid_path(q, "users") => {
                self.web(&format!("{q}/albums"), "playlists", None).await
            }
            "artist" => self.user_tracks(q).await,
            "playlist" => self.playlist(q).await,
            "selection" => self.trending(q).await,
            "track" => Ok(vec![self.track(q).await?]),
            "users" | "playlists" | "tracks" => self.search(q, kind, offset).await,
            _ => Err("Неизвестный раздел".into()),
        }
    }
}
impl MusicProvider for SoundCloud {
    async fn search(&self, query: &str, kind: &str, offset: usize) -> Result<Vec<Item>> {
        let section = match kind {
            "tracks" => "sounds",
            "users" => "people",
            "playlists" => "sets",
            _ => return Err("Нет раздела".into()),
        };
        if self.auth.lock().await.is_some() {
            let json = self
                .json(
                    kind,
                    &[
                        ("q", query),
                        ("limit", "25"),
                        ("linked_partitioning", "true"),
                        ("offset", &offset.to_string()),
                    ],
                )
                .await?;
            Ok(api_items(&json, kind))
        } else {
            let page = format!("/search/{section}");
            let latin = parse::translit(query);
            if latin != query.to_lowercase() && !latin.trim().is_empty() {
                let (original, alias) = tokio::join!(
                    self.web(&page, kind, Some(query)),
                    self.web(&page, kind, Some(&latin))
                );
                if original.is_err() && alias.is_err() {
                    return original;
                }
                let mut seen = std::collections::HashSet::new();
                return Ok(original
                    .into_iter()
                    .flatten()
                    .chain(alias.into_iter().flatten())
                    .filter(|i| seen.insert(i.path.clone()))
                    .collect());
            }
            self.web(&page, kind, Some(query)).await
        }
    }
    async fn track(&self, key: &str) -> Result<Item> {
        if valid_urn(key, "tracks") {
            let data = self.json(&format!("tracks/{key}"), &[]).await?;
            api_items(&Value::Array(vec![data]), "tracks")
                .into_iter()
                .next()
                .ok_or("Трек недоступен".into())
        } else if valid_path(key, "tracks") {
            self.web(key, "single", None)
                .await?
                .into_iter()
                .next()
                .ok_or("Трек недоступен".into())
        } else {
            Err("Некорректная ссылка".into())
        }
    }
    async fn related(&self, key: &str) -> Result<Vec<Item>> {
        self.collection(key, "tracks", "related", "/recommended")
            .await
    }
    async fn user_tracks(&self, key: &str) -> Result<Vec<Item>> {
        self.collection(key, "users", "tracks", "/tracks").await
    }
    async fn playlist(&self, key: &str) -> Result<Vec<Item>> {
        self.collection(key, "playlists", "tracks", "").await
    }
    async fn stream_url(&self, key: &str) -> Result<Stream> {
        if !valid_urn(key, "tracks") {
            return Err("Для этой записи используйте виджет SoundCloud".into());
        }
        let response = self.json(&format!("tracks/{key}/streams"), &[]).await?;
        crate::player::choose(&response)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[tokio::test]
    #[ignore = "Uses public SoundCloud pages"]
    async fn public_live() {
        let sc = SoundCloud::new().unwrap();
        for (kind, q) in [
            ("tracks", "ambient"),
            ("tracks", "автоспорт"),
            ("track", "/myabandonedhome/snowfall-w-oneheart"),
            ("users", "odesza"),
            ("playlists", "odesza"),
            ("related", "/myabandonedhome/snowfall-w-oneheart"),
            ("sets", "/myabandonedhome/snowfall-w-oneheart"),
            ("artist", "/odesza"),
            ("playlist", "/odesza/sets/a-moment-apart-1"),
        ] {
            let rows = sc.browse(kind, q, 0).await.unwrap();
            println!("{} {} {:?}", kind, rows.len(), rows.first());
            assert!(!rows.is_empty());
        }
    }
}
