// Optional live public-provider probe. No keys required.
use sona_lib::api::SoundCloud;
#[tokio::main]
async fn main() {
    let args: Vec<_> = std::env::args().collect();
    let sc = SoundCloud::new().unwrap();
    if args[1] == "art" {
        use std::io::Write;
        std::io::stdout()
            .write_all(
                &sc.artwork(&args[2], args.get(3).map(String::as_str))
                    .await
                    .unwrap(),
            )
            .unwrap();
        return;
    }
    if args[1] == "details" {
        println!(
            "{}",
            serde_json::to_string(&sc.details(&args[2]).await.unwrap()).unwrap()
        );
        return;
    }
    let rows = sc
        .browse(&args[1], &args[2], 0)
        .await
        .expect("public catalogue");
    println!("{}", serde_json::to_string(&rows).unwrap());
}
