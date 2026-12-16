use super::{artwork, Item};
use regex::Regex;
use serde_json::Value;
use std::sync::LazyLock;
pub fn valid_path(path: &str, kind: &str) -> bool {
    let Some(path) = path.strip_prefix('/') else {
        return false;
    };
    let parts = path.split('/').collect::<Vec<_>>();
    if path.len() > 240
        || parts.iter().any(|p| {
            p.is_empty()
                || !p
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b"-_".contains(&b))
        })
    {
        return false;
    }
    match kind {
        "tracks" => parts.len() == 2,
        "users" => parts.len() == 1,
        "playlists" => parts.len() == 3 && parts[1] == "sets",
        _ => false,
    }
}
pub fn valid_urn(urn: &str, kind: &str) -> bool {
    urn.strip_prefix(&format!("soundcloud:{kind}:"))
        .is_some_and(|id| !id.is_empty() && id.len() < 24 && id.bytes().all(|v| v.is_ascii_digit()))
}
fn clean(s: &str) -> String {
    html_escape::decode_html_entities(s.trim())
        .chars()
        .take(180)
        .collect()
}
pub fn public_items(html: &str, kind: &str) -> Vec<Item> {
    static LINK: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#"(?is)<h([12])[^>]*>\s*<a[^>]*?href="([^"]+)"[^>]*>([^<]+)</a>(?:\s*by\s*<a[^>]*>([^<]+)</a>)?"#).unwrap()
    });
    let mut seen = std::collections::HashSet::new();
    LINK.captures_iter(html)
        .filter_map(|cap| {
            let path = &cap[2];
            let single = kind == "single";
            if single != (&cap[1] == "1")
                || !valid_path(path, if single { "tracks" } else { kind })
                || !seen.insert(path.to_owned())
            {
                return None;
            }
            let artist = cap
                .get(4)
                .map(|m| clean(m.as_str()))
                .unwrap_or_else(|| path.split('/').nth(1).unwrap_or("").into());
            Some(Item {
                key: path.to_owned(),
                path: path.to_owned(),
                artist,
                title: clean(&cap[3]),
                genre: String::new(),
                // The page image belongs to the primary track, never to recommendations.
                artwork: if single {
                    artwork::open_graph(html).map(String::from)
                } else {
                    None
                },
                duration: 0.,
                plays: 0,
            })
        })
        .take(3000)
        .collect()
}
pub fn api_items(data: &Value, kind: &str) -> Vec<Item> {
    data.get("collection")
        .unwrap_or(data)
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|x| {
            if x["sharing"] == "private"
                || x["streamable"] == false
                || matches!(x["policy"].as_str(), Some("BLOCK" | "SNIP"))
                || matches!(x["access"].as_str(), Some("blocked" | "preview"))
            {
                return None;
            }
            let path = x["permalink_url"]
                .as_str()?
                .strip_prefix("https://soundcloud.com")?;
            let key = x["urn"]
                .as_str()
                .map(str::to_owned)
                .or_else(|| Some(format!("soundcloud:{kind}:{}", x["id"].as_u64()?)))?;
            if !valid_path(path, kind) || !valid_urn(&key, kind) {
                return None;
            }
            Some(Item {
                key,
                path: path.to_owned(),
                title: clean(x[if kind == "users" { "username" } else { "title" }].as_str()?),
                artist: clean(x["user"]["username"].as_str().unwrap_or("")),
                artwork: x[if kind == "users" {
                    "avatar_url"
                } else {
                    "artwork_url"
                }]
                .as_str()
                .and_then(artwork::cdn)
                .map(String::from),
                genre: clean(x["genre"].as_str().unwrap_or("")),
                plays: x["playback_count"].as_u64().unwrap_or(0),
                duration: x["duration"].as_f64().unwrap_or_default() / 1000.,
            })
        })
        .collect()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn parse_html() {
        let v = public_items(
            r#"<h2><a href="/x/y">A &amp; B</a></h2><h2 itemprop="name"><a itemprop="url" href="/a/b">Title</a>
 by <a href="/a">Author</a></h2><h2><a href="//other.host/x">evil</a></h2>"#,
            "tracks",
        );
        assert_eq!(v.len(), 2);
        assert_eq!(v[0].title, "A & B");
        assert_eq!(v[1].artist, "Author");
        assert!(!valid_path("/a/..", "tracks"));
        assert!(!valid_urn("soundcloud:tracks:1?a", "tracks"));
    }
    #[test]
    fn artwork_follows_the_track() {
        let html = r#"<meta property="og:image" content="https://i1.sndcdn.com/artworks-a-t500x500.jpg"><h1><a href="/a/first">First</a></h1><h2><a href="/b/second">Second</a></h2>"#;
        assert!(public_items(html, "tracks")[0].artwork.is_none());
        assert!(public_items(html, "single")[0].artwork.is_some());
        let v = serde_json::json!([{"id":123,"title":"T","permalink_url":"https://soundcloud.com/a/t","artwork_url":"https://i1.sndcdn.com/artworks-b-large.jpg"}]);
        assert_eq!(
            api_items(&v, "tracks")[0].artwork.as_deref(),
            Some("https://i1.sndcdn.com/artworks-b-large.jpg")
        );
    }
    #[test]
    fn access_filter() {
        let t = serde_json::json!({"title":"L","urn":"soundcloud:tracks:123","permalink_url":"https://soundcloud.com/u/song","duration":42000});
        let mut denied = t.clone();
        denied["access"] = "preview".into();
        let v = api_items(&serde_json::json!({"collection":[t,denied,null]}), "tracks");
        assert_eq!(v.len(), 1);
        assert_eq!(v[0].duration, 42.);
    }
}

pub(super) fn translit(raw: &str) -> String {
    let mut output = String::new();
    for ch in raw.to_lowercase().chars() {
        let letters = [
            "a", "b", "v", "g", "d", "e", "zh", "z", "i", "y", "k", "l", "m", "n", "o", "p", "r",
            "s", "t", "u", "f", "h", "ts", "ch", "sh", "sch", "", "y", "", "e", "yu", "ya",
        ];
        match ch {
            'а'..='я' => output.push_str(letters[ch as usize - 'а' as usize]),
            'ё' => output.push('e'),
            _ => output.push(ch),
        }
    }
    output
}
#[test]
fn cyrillic_search() {
    assert_eq!(translit("Автоспорт"), "avtosport");
}
