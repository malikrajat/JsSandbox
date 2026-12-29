use std::collections::BTreeMap;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use base64::Engine as _;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SecretRecord {
    value: String,
    encrypted: bool,
}

type SecretFile = BTreeMap<String, SecretRecord>;

const REQUIRE_SECURE_SECRETS_ENV: &str = "JSSANDBOX_REQUIRE_SECURE_SECRETS";

fn truthy(value: &str) -> bool {
    matches!(
        value.trim().to_ascii_lowercase().as_str(),
        "1" | "true" | "yes" | "on"
    )
}

fn require_secure_secrets() -> bool {
    std::env::var(REQUIRE_SECURE_SECRETS_ENV)
        .map(|value| truthy(&value))
        .unwrap_or(false)
}

fn read_file(path: &Path) -> Result<SecretFile, String> {
    let raw = match fs::read_to_string(path) {
        Ok(raw) => raw,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(SecretFile::new()),
        Err(error) => return Err(format!("Could not read secrets.json: {error}")),
    };
    if raw.trim().is_empty() {
        return Ok(SecretFile::new());
    }
    serde_json::from_str(&raw).map_err(|_| {
        "The local secrets.json file is not valid JSON. Repair or remove it before saving new keys."
            .to_string()
    })
}

fn write_file(path: &Path, secrets: &SecretFile) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "The secrets path has no parent directory.".to_string())?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;

    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .filter(|name| !name.is_empty())
        .unwrap_or("secrets.json");
    let temporary = parent.join(format!(
        ".{file_name}.{}.tmp",
        uuid::Uuid::new_v4().simple()
    ));
    let body = format!(
        "{}\n",
        serde_json::to_string_pretty(secrets).map_err(|error| error.to_string())?
    );

    let result = (|| -> Result<(), String> {
        let mut options = fs::OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options
            .open(&temporary)
            .map_err(|error| error.to_string())?;
        file.write_all(body.as_bytes())
            .map_err(|error| error.to_string())?;
        file.sync_all().map_err(|error| error.to_string())?;
        drop(file);
        fs::rename(&temporary, path).map_err(|error| error.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o600));
        }
        Ok(())
    })();

    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

#[cfg(windows)]
fn dpapi_encrypt(value: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let input = CRYPT_INTEGER_BLOB {
        cbData: value.len() as u32,
        pbData: value.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };

    let ok = unsafe {
        CryptProtectData(
            &input,
            std::ptr::null(),
            std::ptr::null(),
            std::ptr::null_mut(),
            std::ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok == 0 {
        return Err("Windows could not protect the secret.".to_string());
    }

    let bytes =
        unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) }.to_vec();
    unsafe {
        LocalFree(output.pbData as *mut std::ffi::c_void);
    }
    Ok(bytes)
}

#[cfg(windows)]
fn dpapi_decrypt(value: &[u8]) -> Result<Vec<u8>, String> {
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    let input = CRYPT_INTEGER_BLOB {
        cbData: value.len() as u32,
        pbData: value.as_ptr() as *mut u8,
    };
    let mut output = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };

    let ok = unsafe {
        CryptUnprotectData(
            &input,
            std::ptr::null_mut(),
            std::ptr::null(),
            std::ptr::null_mut(),
            std::ptr::null(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    };
    if ok == 0 {
        return Err("Windows could not unprotect the secret.".to_string());
    }

    let bytes =
        unsafe { std::slice::from_raw_parts(output.pbData, output.cbData as usize) }.to_vec();
    unsafe {
        LocalFree(output.pbData as *mut std::ffi::c_void);
    }
    Ok(bytes)
}

fn encode(value: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(value)
}

fn decode(value: &str) -> Option<Vec<u8>> {
    base64::engine::general_purpose::STANDARD.decode(value).ok()
}

#[cfg(windows)]
fn encrypt(value: &str) -> (String, bool) {
    match dpapi_encrypt(value.as_bytes()) {
        Ok(encrypted) => (encode(&encrypted), true),
        Err(_) => (value.to_string(), false),
    }
}

#[cfg(windows)]
fn decrypt(record: &SecretRecord) -> Option<String> {
    if !record.encrypted {
        return Some(record.value.clone());
    }
    let bytes = decode(&record.value)?;
    let plain = dpapi_decrypt(&bytes).ok()?;
    String::from_utf8(plain).ok()
}

#[cfg(not(windows))]
fn keyring_entry(name: &str) -> Result<keyring::Entry, keyring::Error> {
    keyring::Entry::new("JsSandbox", &format!("secret:{name}"))
}

#[cfg(not(windows))]
fn encrypt(value: &str) -> (String, bool) {
    (value.to_string(), false)
}

pub fn get_secret(path: &Path, name: &str) -> Option<String> {
    #[cfg(not(windows))]
    {
        if let Ok(entry) = keyring_entry(name) {
            if let Ok(value) = entry.get_password() {
                return Some(value);
            }
        }
    }

    let secrets = read_file(path).ok()?;
    let record = secrets.get(name)?;
    if !record.encrypted && require_secure_secrets() {
        return None;
    }
    #[cfg(windows)]
    {
        decrypt(record)
    }
    #[cfg(not(windows))]
    {
        if record.encrypted {
            None
        } else {
            Some(record.value.clone())
        }
    }
}

pub fn set_secret(path: &Path, name: &str, value: &str) -> Result<(), String> {
    #[cfg(not(windows))]
    {
        if let Ok(entry) = keyring_entry(name) {
            if entry.set_password(value).is_ok() {
                if let Ok(mut secrets) = read_file(path) {
                    if secrets.remove(name).is_some() {
                        write_file(path, &secrets)?;
                    }
                }
                return Ok(());
            }
        }
    }

    let (encoded, encrypted) = encrypt(value);
    if !encrypted && require_secure_secrets() {
        return Err(format!(
            "Secure credential storage is unavailable and plaintext fallback is disabled by {REQUIRE_SECURE_SECRETS_ENV}."
        ));
    }
    let mut secrets = read_file(path)?;
    secrets.insert(
        name.to_string(),
        SecretRecord {
            value: encoded,
            encrypted,
        },
    );
    write_file(path, &secrets)
}

pub fn clear_secret(path: &Path, name: &str) -> Result<(), String> {
    #[cfg(not(windows))]
    {
        if let Ok(entry) = keyring_entry(name) {
            let _ = entry.delete_credential();
        }
    }

    let mut secrets = read_file(path)?;
    if secrets.remove(name).is_some() {
        write_file(path, &secrets)?;
    }
    Ok(())
}

pub fn has_secret(path: &Path, name: &str) -> bool {
    get_secret(path, name).is_some()
}

pub fn ai_key_secret_name(provider_id: Option<&str>) -> String {
    let normalized = provider_id
        .unwrap_or("")
        .trim()
        .to_lowercase()
        .chars()
        .take(80)
        .collect::<String>();
    if normalized.is_empty() || normalized == "openai" {
        "apiKey".to_string()
    } else {
        format!("apiKey:{normalized}")
    }
}

pub fn secrets_path(user_data: &Path) -> PathBuf {
    user_data.join("secrets.json")
}

#[cfg(test)]
mod tests {
    use super::{ai_key_secret_name, clear_secret, get_secret, set_secret, truthy};
    use std::fs;

    #[test]
    fn round_trips_secrets_and_restricts_file_permissions() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("secrets.json");

        set_secret(&path, "test-key", "secret-value").unwrap();
        assert_eq!(
            get_secret(&path, "test-key").as_deref(),
            Some("secret-value")
        );

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = fs::metadata(&path).unwrap().permissions().mode() & 0o777;
            assert_eq!(mode, 0o600);
        }

        clear_secret(&path, "test-key").unwrap();
        assert_eq!(get_secret(&path, "test-key"), None);
    }

    #[test]
    fn refuses_to_overwrite_a_corrupt_secrets_file() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("secrets.json");
        fs::write(&path, "not valid json").unwrap();

        assert_eq!(get_secret(&path, "test-key"), None);
        assert!(set_secret(&path, "test-key", "value").is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "not valid json");
    }

    #[test]
    fn provider_keys_use_distinct_names() {
        assert_eq!(ai_key_secret_name(Some("openai")), "apiKey");
        assert_eq!(ai_key_secret_name(None), "apiKey");
        assert_eq!(ai_key_secret_name(Some("anthropic")), "apiKey:anthropic");
        assert_eq!(ai_key_secret_name(Some("ollama")), "apiKey:ollama");
        assert_ne!(
            ai_key_secret_name(Some("openai")),
            ai_key_secret_name(Some("anthropic"))
        );
    }

    #[test]
    fn parses_boolean_environment_flags() {
        assert!(truthy("1"));
        assert!(truthy(" true "));
        assert!(truthy("YES"));
        assert!(truthy("On"));
        assert!(!truthy("0"));
        assert!(!truthy("false"));
        assert!(!truthy(""));
    }
}
