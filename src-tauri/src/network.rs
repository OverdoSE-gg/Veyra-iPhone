// The account endpoint is fixed. No redirects, even when connecting through an external proxy.
use crate::api::Result;
use reqwest::{redirect::Policy, Client, Url};
use serde_json::{json, Value};
use std::time::Duration;
fn client() -> Result<Client> {
    Client::builder()
        .redirect(Policy::none())
        .connect_timeout(Duration::from_secs(9))
        .timeout(Duration::from_secs(22))
        .user_agent(concat!("Veyra/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|_| "network".into())
}
fn transport(err: &reqwest::Error) -> &'static str {
    use std::error::Error;
    if err.is_timeout() {
        return "timeout";
    }
    let mut cause = err.source();
    while let Some(inner) = cause {
        let note = inner.to_string().to_lowercase();
        if note.contains("certificate") || note.contains("tls") {
            return "tls";
        }
        if note.contains("dns") || note.contains("resolve") {
            return "dns";
        }
        if note.contains("proxy") {
            return "proxy";
        }
        cause = inner.source()
    }
    "network"
}
fn safe_read(body: &Value) -> bool {
    matches!(
        body["action"].as_str(),
        Some(
            "status"
                | "pull"
                | "people"
                | "person"
                | "stats"
                | "me"
                | "notes"
                | "spotify"
                | "search"
                | "playlist"
        )
    )
}
fn status_error(code: u16) -> &'static str {
    match code {
        300..=399 => "redirect",
        403 => "denied",
        404 => "endpoint",
        407 => "proxy",
        408 | 504 => "timeout",
        413 => "size",
        429 => "rate",
        500..=599 => "server",
        _ => "response",
    }
}
#[cfg_attr(feature = "native", tauri::command)]
pub async fn sona_account(body: Value) -> Result<Value> {
    // Build a fresh connection so a changed Windows proxy is picked up on retry.
    for attempt in 0..2 {
        if attempt != 0 {
            tokio::time::sleep(Duration::from_millis(500)).await;
        }
        let response = match client()?
            .post("https://overdoze.su/api/sona.php")
            .json(&body)
            .send()
            .await
        {
            Ok(v) => v,
            Err(e) => {
                let reason = transport(&e);
                // A connect failure precedes transmission. Never replay a submitted write.
                if attempt == 0
                    && (e.is_connect() || safe_read(&body))
                    && matches!(reason, "network" | "timeout" | "dns")
                {
                    continue;
                }
                return Err(reason.into());
            }
        };
        let code = response.status().as_u16();
        if attempt == 0 && safe_read(&body) && matches!(code, 408 | 502 | 503 | 504) {
            continue;
        }
        if response.status().is_redirection()
            || !response
                .headers()
                .get("content-type")
                .and_then(|v| v.to_str().ok())
                .unwrap_or("")
                .to_ascii_lowercase()
                .starts_with("application/json")
        {
            return Err(status_error(code).into());
        }
        let data: Value = response.json().await.map_err(|_| status_error(code))?;
        if !data.is_object() || (!(200..300).contains(&code) && !data["error"].is_string()) {
            return Err(status_error(code).into());
        }
        return Ok(data);
    }
    Err("network".into())
}
#[cfg(test)]
mod connection_tests {
    use super::*;
    #[test]
    fn retry_only_read_operations() {
        for action in [
            "sync", "signin", "signup", "listen", "comment", "friend", "erase", "logout",
        ] {
            assert!(!safe_read(&json!({"action": action})));
        }
        assert!(safe_read(&json!({"action":"pull"})));
        assert_eq!(status_error(302), "redirect");
        assert_eq!(status_error(407), "proxy");
        assert_eq!(status_error(429), "rate");
        assert_eq!(status_error(504), "timeout");
    }
    #[tokio::test]
    #[ignore = "public Sona status"]
    async fn status_live() {
        assert_eq!(
            sona_account(json!({"action":"status"})).await.unwrap()["version"],
            1
        )
    }
}
#[cfg_attr(feature = "native", tauri::command)]
pub async fn apple_search(q: String) -> Result<Value> {
    let url = Url::parse_with_params(
        "https://itunes.apple.com/search",
        &[("term", q.as_str()), ("entity", "song"), ("limit", "30")],
    )
    .map_err(|_| "query")?;
    let data: Value = client()?
        .get(url)
        .send()
        .await
        .map_err(|_| "network")?
        .json()
        .await
        .map_err(|_| "network")?;
    let rows:Vec<_>=data["results"].as_array().into_iter().flatten().filter_map(|r|Some(json!({"title":r["trackName"].as_str()?,"artist":r["artistName"].as_str()?,"url":r["trackViewUrl"].as_str()?}))).collect();
    Ok(json!(rows))
}
pub fn link(raw: &str) -> Result<String> {
    let u = Url::parse(raw).map_err(|_| "url")?;
    if u.scheme() != "https"
        || !matches!(
            u.host_str(),
            Some("open.spotify.com" | "music.apple.com" | "bandcamp.com" | "music.youtube.com")
        )
        || !u.username().is_empty()
        || u.password().is_some()
        || u.port().is_some()
    {
        return Err("url".into());
    }
    Ok(u.to_string())
}
#[cfg(feature = "native")]
#[tauri::command]
pub fn external(url: String) -> Result<()> {
    let u = link(&url)?;
    #[cfg(target_os = "ios")]
    {
        let safe = std::ffi::CString::new(u).map_err(|_| "url")?;
        unsafe {
            extern "C" {
                fn veyra_open_url(url: *const std::ffi::c_char);
            }
            veyra_open_url(safe.as_ptr());
        }
        Ok(())
    }
    #[cfg(not(target_os = "ios"))]
    {
        #[cfg(target_os = "windows")]
        let cmd = "explorer.exe";
        #[cfg(not(target_os = "windows"))]
        let cmd = "xdg-open";
        std::process::Command::new(cmd)
            .arg(u)
            .spawn()
            .map(|_| ())
            .map_err(|_| "open".into())
    }
}
