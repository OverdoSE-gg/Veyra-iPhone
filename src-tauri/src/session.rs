//! Active session token protected with DPAPI on Windows or Keychain on iOS.
use tauri::Manager;
type Result<T> = std::result::Result<T, String>;

#[cfg(windows)]
fn protect(data: &mut [u8], seal: bool) -> Result<Vec<u8>> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::{Foundation::LocalFree, Security::Cryptography::*};
    let input = CRYPT_INTEGER_BLOB {
        cbData: data.len() as u32,
        pbData: data.as_mut_ptr(),
    };
    let mut out = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: null_mut(),
    };
    // DPAPI owns the output until LocalFree. Both calls are synchronous.
    unsafe {
        let ok = if seal {
            CryptProtectData(
                &input,
                null(),
                null(),
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        } else {
            CryptUnprotectData(
                &input,
                null_mut(),
                null(),
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        };
        if ok == 0 || out.pbData.is_null() {
            return Err("protection".into());
        }
        let result = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        LocalFree(out.pbData.cast());
        Ok(result)
    }
}
#[cfg(not(any(windows, target_os = "ios")))]
fn protect(_: &mut [u8], _: bool) -> Result<Vec<u8>> {
    Err("unsupported".into())
}

#[cfg(not(target_os = "ios"))]
#[tauri::command]
pub fn saved_login(
    app: tauri::AppHandle,
    operation: String,
    token: Option<String>,
) -> Result<Option<String>> {
    let path = app
        .path()
        .app_data_dir()
        .map_err(|_| "storage")?
        .join("login.dpapi");
    match operation.as_str() {
        "load" => {
            if !path.is_file() {
                return Ok(None);
            }
            let mut bytes = std::fs::read(&path).map_err(|_| "storage")?;
            if bytes.len() > 16384 {
                return Err("storage".into());
            }
            let value = String::from_utf8(protect(&mut bytes, false)?).map_err(|_| "storage")?;
            Ok(Some(value))
        }
        "save" => {
            let value = token.ok_or("storage")?;
            if value.len() != 64 || !value.bytes().all(|b| b.is_ascii_hexdigit()) {
                return Err("storage".into());
            }
            let encrypted = protect(&mut value.into_bytes(), true)?;
            std::fs::write(path, encrypted).map_err(|_| "storage")?;
            Ok(None)
        }
        "clear" => {
            if path.is_file() {
                std::fs::remove_file(path).map_err(|_| "storage")?
            }
            Ok(None)
        }
        _ => Err("action".into()),
    }
}

// Persist only the opaque, revocable session. No password goes into the bundle or SQLite.
#[cfg(target_os = "ios")]
#[tauri::command]
pub fn saved_login(operation: String, token: Option<String>) -> Result<Option<String>> {
    use security_framework::passwords::{
        delete_generic_password, get_generic_password, set_generic_password,
    };
    const SERVICE: &str = "app.veyra.session";
    const KEY: &str = "current";
    match operation.as_str() {
        "load" => match get_generic_password(SERVICE, KEY) {
            Ok(bytes) => String::from_utf8(bytes)
                .map(Some)
                .map_err(|_| "storage".into()),
            Err(e) if e.code() == -25300 => Ok(None),
            Err(_) => Err("storage".into()),
        },
        "save" => {
            let v = token.ok_or("storage")?;
            if v.len() != 64 || !v.bytes().all(|b| b.is_ascii_hexdigit()) {
                return Err("storage".into());
            }
            set_generic_password(SERVICE, KEY, v.as_bytes()).map_err(|_| "storage")?;
            Ok(None)
        }
        "clear" => match delete_generic_password(SERVICE, KEY) {
            Ok(()) => Ok(None),
            Err(e) if e.code() == -25300 => Ok(None),
            Err(_) => Err("storage".into()),
        },
        _ => Err("action".into()),
    }
}
