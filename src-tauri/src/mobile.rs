use crate::{
    api::{Result, SoundCloud},
    network,
    player::Media,
};
use base64::{engine::general_purpose::STANDARD, Engine};
use jni::{
    objects::{JClass, JString},
    sys::jstring,
    JNIEnv,
};
use serde_json::{json, Value};
use std::sync::LazyLock;

static RUNTIME: LazyLock<tokio::runtime::Runtime> = LazyLock::new(|| {
    tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .unwrap()
});
static SC: LazyLock<SoundCloud> = LazyLock::new(|| SoundCloud::new().unwrap());
static MEDIA: LazyLock<Media> = LazyLock::new(Media::default);
async fn dispatch(cmd: &str, a: &Value) -> Result<Value> {
    let field = |k: &str| a[k].as_str().ok_or_else(|| "args".to_owned());
    let binary = |v: Vec<u8>| json!({"base64":STANDARD.encode(v)});
    Ok(match cmd {
        "sc_connect" => json!(
            SC.connect(field("id")?.into(), field("secret")?.into())
                .await?
        ),
        "sc_browse" => json!(
            SC.browse(
                field("kind")?,
                field("q")?,
                a["offset"].as_u64().unwrap_or(0) as usize
            )
            .await?
        ),
        "sc_share" => json!(SC.share(field("url")?).await?),
        "sc_details" => json!(SC.details(field("path")?).await?),
        "sc_artwork" if a["online"] == true => {
            binary(SC.artwork(field("path")?, a["hint"].as_str()).await?)
        }
        "sc_stream" => json!(MEDIA.start(&SC, field("key")?).await?),
        "sc_media" => binary(
            MEDIA
                .read(
                    &SC,
                    a["id"].as_u64().ok_or("id")?,
                    serde_json::from_value(a["range"].clone()).map_err(|_| "range")?,
                )
                .await?,
        ),
        "apple_search" => network::apple_search(field("q")?.into()).await?,
        "sona_account" => network::sona_account(a["body"].clone()).await?,
        "external" => json!(network::link(field("url")?)?),
        _ => return Err("unavailable".into()),
    })
}
#[no_mangle]
pub extern "system" fn Java_app_sonaplayer_music_MainActivity_request(
    mut env: JNIEnv,
    _class: JClass,
    data: JString,
) -> jstring {
    let answer = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        let input: String = env
            .get_string(&data)
            .map_err(|_| "string".to_string())?
            .into();
        let v: Value = serde_json::from_str(&input).map_err(|_| "json".to_string())?;
        RUNTIME.block_on(dispatch(v["cmd"].as_str().unwrap_or(""), &v["args"]))
    }))
    .unwrap_or_else(|_| Err("native".to_string()));
    let out = match answer {
        Ok(v) => json!({"value":v}),
        Err(e) => json!({"error":e}),
    };
    env.new_string(out.to_string())
        .map(|s| s.into_raw())
        .unwrap_or(std::ptr::null_mut())
}
