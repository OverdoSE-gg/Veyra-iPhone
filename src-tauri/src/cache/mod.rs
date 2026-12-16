//! A bounded, best-effort disk cache, separate from the user's library.
use rusqlite::{params, Connection, OptionalExtension};
use std::{path::Path, sync::Mutex};
pub struct Covers {
    db: Mutex<Option<Connection>>,
    pub slots: tokio::sync::Semaphore,
}
impl Covers {
    pub fn open(path: impl AsRef<Path>) -> Self {
        let conn=Connection::open(path).and_then(|c|{
            c.execute_batch("CREATE TABLE IF NOT EXISTS covers(path TEXT PRIMARY KEY, data BLOB NOT NULL, updated INTEGER NOT NULL, hint TEXT NOT NULL)")?;
            Ok(c)
        }).ok();
        Self {
            db: Mutex::new(conn),
            slots: tokio::sync::Semaphore::new(4),
        }
    }
    pub fn read(&self, path: &str, hint: &str, offline: bool) -> Option<Vec<u8>> {
        let guard = self.db.lock().ok()?;
        guard.as_ref()?.query_row("SELECT data FROM covers WHERE path=?1 AND (?2 OR (updated > unixepoch()-86400 AND (?3='' OR hint=?3)))",params![path,offline,hint],|row|row.get(0)).optional().ok()?
    }
    pub fn put(&self, path: &str, hint: &str, data: &[u8]) {
        let Ok(mut guard) = self.db.lock() else {
            return;
        };
        let Some(c) = guard.as_mut() else { return };
        let Ok(tx) = c.transaction() else { return };
        if tx
            .execute(
                "INSERT OR REPLACE INTO covers VALUES(?1,?2,unixepoch(),?3)",
                params![path, data, hint],
            )
            .is_err()
        {
            return;
        }
        if tx.execute("DELETE FROM covers WHERE rowid IN (SELECT rowid FROM (SELECT rowid,SUM(length(data)) OVER (ORDER BY updated DESC,rowid DESC) AS bytes FROM covers) WHERE bytes>50331648)",[]).is_ok(){let _=tx.commit();}
    }
}
#[test]
fn only_fresh_unmodified_image_or_offline() {
    let cache = Covers::open(":memory:");
    cache.put("/a/b", "art", b"test");
    assert_eq!(cache.read("/a/b", "", false).unwrap(), b"test");
    assert!(cache.read("/a/b", "new", false).is_none());
    assert!(cache.read("/a/b", "new", true).is_some());
}
