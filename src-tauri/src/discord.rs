//! Rich Presence over the local Discord desktop IPC transport. No user token is needed.
#[tauri::command]
pub fn discord_presence(client_id: String, title: String, artist: String) {
    #[cfg(windows)]
    windows::send(client_id, title, artist);
    #[cfg(not(windows))]
    let _ = (client_id, title, artist);
}
#[cfg(windows)]
mod windows {
    use serde_json::{json, Value};
    use std::{
        fs::{File, OpenOptions},
        io::{self, Read, Write},
        sync::{mpsc, OnceLock},
    };
    type Update = (String, String, String);
    static TX: OnceLock<mpsc::SyncSender<Update>> = OnceLock::new();
    fn write_frame(f: &mut File, op: u32, data: &[u8]) -> io::Result<()> {
        let mut frame = Vec::with_capacity(data.len() + 8);
        frame.extend(op.to_le_bytes());
        frame.extend((data.len() as u32).to_le_bytes());
        frame.extend(data);
        f.write_all(&frame)
    }
    fn transact(f: &mut File, op: u32, msg: Value) -> io::Result<()> {
        write_frame(f, op, msg.to_string().as_bytes())?;
        loop {
            let mut h = [0u8; 8];
            f.read_exact(&mut h)?;
            let n = u32::from_le_bytes(h[4..].try_into().unwrap()) as usize;
            if n > 65536 {
                return Err(io::ErrorKind::InvalidData.into());
            }
            let mut body = vec![0; n];
            f.read_exact(&mut body)?;
            match u32::from_le_bytes(h[..4].try_into().unwrap()) {
                3 => write_frame(f, 4, &body)?,
                1 => {
                    let val: Value = serde_json::from_slice(&body)?;
                    if val["evt"] == "ERROR" {
                        return Err(io::ErrorKind::InvalidData.into());
                    }
                    if (op == 0 && val["evt"] == "READY")
                        || (op == 1 && val["nonce"] == msg["nonce"])
                    {
                        return Ok(());
                    }
                }
                _ => return Err(io::ErrorKind::ConnectionAborted.into()),
            }
        }
    }
    fn connect(id: &str) -> io::Result<File> {
        for i in 0..10 {
            if let Ok(mut f) = OpenOptions::new()
                .read(true)
                .write(true)
                .open(format!(r"\\.\pipe\discord-ipc-{i}"))
            {
                transact(&mut f, 0, json!({"v":1,"client_id":id}))?;
                return Ok(f);
            }
        }
        Err(io::ErrorKind::NotFound.into())
    }
    fn short(s: &str) -> String {
        let mut text = s.trim().to_owned();
        while text.len() > 124 {
            text.pop();
        }
        if text.chars().count() < 2 {
            text.push_str(" · Veyra");
        }
        text
    }
    fn run(rx: mpsc::Receiver<Update>) {
        let mut pipe: Option<File> = None;
        let mut prev = String::new();
        for (n, (id, title, artist)) in rx.into_iter().enumerate() {
            if prev != id {
                pipe = None;
                prev = id.clone();
            }
            let mut activity = Value::Null;
            if !title.is_empty()
                && (17..=20).contains(&id.len())
                && id.bytes().all(|v| v.is_ascii_digit())
            {
                if pipe.is_none() {
                    pipe = connect(&id).ok();
                }
                activity = json!({"type":2,"details":short(&title),"state":short(&artist),"buttons":[{"label":"Скачать Veyra","url":"https://overdoze.su/"}]});
            }
            if let Some(f) = &mut pipe {
                if transact(f,1,json!({"cmd":"SET_ACTIVITY","args":{"pid":std::process::id(),"activity":activity},"nonce":n.to_string()})).is_err() || title.is_empty(){pipe=None}
            }
        }
    }
    pub fn send(id: String, title: String, artist: String) {
        let tx = TX.get_or_init(|| {
            let (tx, rx) = mpsc::sync_channel(16);
            std::thread::spawn(move || run(rx));
            tx
        });
        let _ = tx.try_send((id, title, artist));
    }
}
