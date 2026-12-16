//! A single versioned UI snapshot. Includes saved track references. No credentials or audio.
use rusqlite::{Connection, OptionalExtension, Result};
use std::path::Path;

pub struct Database(Connection);

impl Database {
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let db = Connection::open(path)?;
        db.execute_batch(
            "CREATE TABLE IF NOT EXISTS ui_state_v2 (
            id INTEGER PRIMARY KEY CHECK(id=1),
            snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=4194304)
        );",
        )?;
        if db.table_exists(None, "ui_state")? {
            db.execute(
                "INSERT OR IGNORE INTO ui_state_v2 SELECT id,snapshot FROM ui_state",
                [],
            )?;
        }
        Ok(Self(db))
    }

    pub fn load(&self) -> Result<Option<String>> {
        self.0
            .query_row("SELECT snapshot FROM ui_state_v2 WHERE id=1", [], |row| {
                row.get(0)
            })
            .optional()
    }

    pub fn save(&self, state: &str) -> Result<()> {
        self.0.execute(
            "INSERT INTO ui_state_v2 VALUES (1, ?1)
            ON CONFLICT(id) DO UPDATE SET snapshot=excluded.snapshot",
            [state],
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reopen_reads_last_committed_state() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sona.sqlite3");
        let state = r#"{"version":1,"theme":"dark","favorites":[0,4]}"#;
        Database::open(&path).unwrap().save(state).unwrap();
        let db = Database::open(&path).unwrap();
        let oversized = format!(r#"{{"name":"{}"}}"#, "a".repeat(4_194_304));
        assert!(db.save(&oversized).is_err());
        assert_eq!(db.load().unwrap().as_deref(), Some(state));
    }
    #[test]
    fn old_snapshot_migrates_only_once() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("sona.sqlite3");
        Connection::open(&path)
            .unwrap()
            .execute_batch(
                r#"CREATE TABLE ui_state(id INTEGER PRIMARY KEY, snapshot TEXT);
           INSERT INTO ui_state VALUES(1, '{"version":1}');"#,
            )
            .unwrap();
        let db = Database::open(&path).unwrap();
        assert_eq!(db.load().unwrap().as_deref(), Some(r#"{"version":1}"#));
        db.save(r#"{"name":"updated"}"#).unwrap();
        drop(db);
        assert_eq!(
            Database::open(&path).unwrap().load().unwrap().as_deref(),
            Some(r#"{"name":"updated"}"#)
        );
    }
    #[test]
    fn invalid_update_preserves_previous_value() {
        let db = Database::open(":memory:").unwrap();
        assert_eq!(db.load().unwrap(), None);
        db.save("{}").unwrap();
        let state = r#"{"theme":"light","title":"Любимое"}"#;
        db.save(state).unwrap();
        assert!(db.save("no json").is_err());
        assert_eq!(db.load().unwrap().as_deref(), Some(state));
    }
}
