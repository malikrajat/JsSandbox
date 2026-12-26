use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

const MAX_ENTRIES: usize = 500;
const MAX_KEY_BYTES: usize = 1024;
const MAX_VALUE_BYTES: usize = 2_000_000;
const MAX_TOTAL_BYTES: usize = 8_000_000;

/// Best-effort import of the keys Chromium keeps in the Electron 2.x
/// localStorage LevelDB write-ahead log. The Tauri window uses a different
/// origin, so this copies only JsSandbox keys into its storage on first launch.
pub fn take_electron_local_storage(user_data: &Path) -> BTreeMap<String, String> {
    let marker = user_data.join(".electron-migration-v1");
    if marker.is_file() {
        return BTreeMap::new();
    }
    let values = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        electron_local_storage(user_data)
    }))
    .unwrap_or_default();
    if !values.is_empty() {
        let _ = fs::write(marker, "v1\n");
    }
    values
}

fn electron_local_storage(user_data: &Path) -> BTreeMap<String, String> {
    let directory = user_data.join("Local Storage").join("leveldb");
    let Ok(entries) = fs::read_dir(&directory) else {
        return BTreeMap::new();
    };

    let mut logs = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|path| {
            path.extension()
                .and_then(|extension| extension.to_str())
                .map(|extension| extension.eq_ignore_ascii_case("log"))
                .unwrap_or(false)
        })
        .collect::<Vec<_>>();
    logs.sort();

    let mut values = read_compacted(&directory);
    for log in logs {
        let Ok(bytes) = fs::read(log) else {
            continue;
        };
        for batch in read_log(&bytes) {
            apply_batch(&batch, &mut values);
        }
    }

    let mut result = BTreeMap::new();
    let mut total = 0;
    for (key, value) in values {
        if !key.starts_with("jssandbox:") || key.len() > MAX_KEY_BYTES {
            continue;
        }
        if value.len() > MAX_VALUE_BYTES {
            continue;
        }
        total += key.len() + value.len();
        if result.len() >= MAX_ENTRIES || total > MAX_TOTAL_BYTES {
            break;
        }
        result.insert(key, value);
    }
    result
}

fn read_compacted(directory: &Path) -> BTreeMap<String, String> {
    let Ok(entries) = fs::read_dir(directory) else {
        return BTreeMap::new();
    };
    let has_tables = entries.flatten().any(|entry| {
        entry
            .path()
            .extension()
            .and_then(|extension| extension.to_str())
            .map(|extension| extension.eq_ignore_ascii_case("ldb"))
            .unwrap_or(false)
    });
    if !has_tables {
        return BTreeMap::new();
    }

    let Ok(temporary) = tempfile::tempdir() else {
        return BTreeMap::new();
    };
    let Ok(entries) = fs::read_dir(directory) else {
        return BTreeMap::new();
    };
    for entry in entries.flatten() {
        if entry
            .file_type()
            .map(|kind| kind.is_file())
            .unwrap_or(false)
        {
            let _ = fs::copy(entry.path(), temporary.path().join(entry.file_name()));
        }
    }

    let options = rusty_leveldb::Options {
        create_if_missing: false,
        error_if_exists: false,
        ..Default::default()
    };
    let Ok(mut database) = rusty_leveldb::DB::open(temporary.path(), options) else {
        return BTreeMap::new();
    };
    let Ok(mut iterator) = database.new_iter() else {
        return BTreeMap::new();
    };

    use rusty_leveldb::LdbIterator;
    let mut values = BTreeMap::new();
    iterator.seek_to_first();
    while let Some((key, value)) = iterator.next() {
        if let (Some(key), Some(value)) = (decode_key(&key), decode_value(&value)) {
            values.insert(key, value);
        }
    }
    values
}

fn read_log(bytes: &[u8]) -> Vec<Vec<u8>> {
    const BLOCK: usize = 32 * 1024;
    let mut records = Vec::new();
    let mut offset = 0;
    let mut fragments: Vec<u8> = Vec::new();

    while offset + 7 <= bytes.len() {
        let block_offset = offset % BLOCK;
        if block_offset + 7 > BLOCK {
            offset += BLOCK - block_offset;
            continue;
        }

        let length = u16::from_le_bytes([bytes[offset + 4], bytes[offset + 5]]) as usize;
        let kind = bytes[offset + 6];
        if length == 0 && kind == 0 {
            offset += BLOCK - block_offset;
            continue;
        }
        if offset + 7 + length > bytes.len() {
            break;
        }

        let payload = &bytes[offset + 7..offset + 7 + length];
        match kind {
            1 => {
                records.push(payload.to_vec());
                fragments.clear();
            }
            2 => {
                fragments.clear();
                fragments.extend_from_slice(payload);
            }
            3 => fragments.extend_from_slice(payload),
            4 => {
                fragments.extend_from_slice(payload);
                records.push(std::mem::take(&mut fragments));
            }
            _ => fragments.clear(),
        }
        offset += 7 + length;
    }

    records
}

fn apply_batch(batch: &[u8], values: &mut BTreeMap<String, String>) {
    if batch.len() < 12 {
        return;
    }
    let mut offset = 12;
    while offset < batch.len() {
        let tag = batch[offset];
        offset += 1;
        let Some(key_length) = read_varint(batch, &mut offset) else {
            break;
        };
        if offset + key_length > batch.len() {
            break;
        }
        let key = &batch[offset..offset + key_length];
        offset += key_length;

        if tag == 0 {
            if let Some(key) = decode_key(key) {
                values.remove(&key);
            }
            continue;
        }
        if tag != 1 {
            break;
        }

        let Some(value_length) = read_varint(batch, &mut offset) else {
            break;
        };
        if offset + value_length > batch.len() {
            break;
        }
        let value = &batch[offset..offset + value_length];
        offset += value_length;

        if let (Some(key), Some(value)) = (decode_key(key), decode_value(value)) {
            values.insert(key, value);
        }
    }
}

fn read_varint(bytes: &[u8], offset: &mut usize) -> Option<usize> {
    let mut result = 0usize;
    let mut shift = 0;
    while *offset < bytes.len() && shift < 64 {
        let byte = bytes[*offset];
        *offset += 1;
        result |= ((byte & 0x7f) as usize) << shift;
        if byte & 0x80 == 0 {
            return Some(result);
        }
        shift += 7;
    }
    None
}

fn decode_key(bytes: &[u8]) -> Option<String> {
    let text = std::str::from_utf8(bytes).ok()?;
    let start = text.find("jssandbox:")?;
    Some(text[start..].to_string())
}

fn decode_value(bytes: &[u8]) -> Option<String> {
    if let Some(bytes) = bytes.strip_prefix(&[1]) {
        return String::from_utf8(bytes.to_vec()).ok();
    }
    if let Some(bytes) = bytes.strip_prefix(&[0]) {
        if bytes.len() % 2 != 0 {
            return None;
        }
        let units = bytes
            .chunks_exact(2)
            .map(|chunk| u16::from_le_bytes([chunk[0], chunk[1]]))
            .collect::<Vec<_>>();
        return String::from_utf16(&units).ok();
    }
    String::from_utf8(bytes.to_vec()).ok()
}

#[cfg(test)]
mod tests {
    use super::{
        apply_batch, decode_key, decode_value, read_log, read_varint, take_electron_local_storage,
    };
    use std::collections::BTreeMap;
    use std::fs;

    const KEY_PREFIX: &[u8] = b"https://app.test\x00\x01";

    fn varint(mut value: usize) -> Vec<u8> {
        let mut output = Vec::new();
        loop {
            let mut byte = (value & 0x7f) as u8;
            value >>= 7;
            if value != 0 {
                byte |= 0x80;
            }
            output.push(byte);
            if value == 0 {
                return output;
            }
        }
    }

    fn physical_record(kind: u8, payload: &[u8]) -> Vec<u8> {
        let mut record = vec![0, 0, 0, 0];
        record.extend_from_slice(&(payload.len() as u16).to_le_bytes());
        record.push(kind);
        record.extend_from_slice(payload);
        record
    }

    fn prefixed_key(name: &str) -> Vec<u8> {
        let mut key = KEY_PREFIX.to_vec();
        key.extend_from_slice(name.as_bytes());
        key
    }

    fn put(name: &str, value: &[u8]) -> Vec<u8> {
        let key = prefixed_key(name);
        let mut record = vec![1];
        record.extend_from_slice(&varint(key.len()));
        record.extend_from_slice(&key);
        record.extend_from_slice(&varint(value.len()));
        record.extend_from_slice(value);
        record
    }

    fn delete(name: &str) -> Vec<u8> {
        let key = prefixed_key(name);
        let mut record = vec![0];
        record.extend_from_slice(&varint(key.len()));
        record.extend_from_slice(&key);
        record
    }

    fn batch(records: &[Vec<u8>]) -> Vec<u8> {
        let mut payload = vec![0u8; 12];
        for record in records {
            payload.extend_from_slice(record);
        }
        payload
    }

    fn text_value(value: &str) -> Vec<u8> {
        let mut bytes = vec![1];
        bytes.extend_from_slice(value.as_bytes());
        bytes
    }

    #[test]
    fn decodes_keys_and_localstorage_values() {
        assert_eq!(
            decode_key(&prefixed_key("jssandbox:settings.v1")).as_deref(),
            Some("jssandbox:settings.v1")
        );
        assert_eq!(decode_key(b"https://app.test\x00\x01other:key"), None);
        assert_eq!(decode_value(&[1, b'h', b'i']).as_deref(), Some("hi"));
        let mut utf16 = vec![0];
        for unit in "hi".encode_utf16() {
            utf16.extend_from_slice(&unit.to_le_bytes());
        }
        assert_eq!(decode_value(&utf16).as_deref(), Some("hi"));
        assert_eq!(decode_value(&[0, 1]), None);
        assert_eq!(decode_value(b"raw").as_deref(), Some("raw"));
    }

    #[test]
    fn reads_varints_and_log_records() {
        let mut offset = 0;
        assert_eq!(read_varint(&[0xac, 0x02], &mut offset), Some(300));
        assert_eq!(offset, 2);
        let mut offset = 0;
        assert_eq!(read_varint(&[0x80], &mut offset), None);
        let mut offset = 0;
        assert_eq!(read_varint(&[], &mut offset), None);

        let full = physical_record(1, b"first");
        assert_eq!(read_log(&full), vec![b"first".to_vec()]);

        let mut fragmented = physical_record(2, b"foo");
        fragmented.extend_from_slice(&physical_record(3, b"bar"));
        fragmented.extend_from_slice(&physical_record(4, b"baz"));
        assert_eq!(read_log(&fragmented), vec![b"foobarbaz".to_vec()]);

        let mut truncated = physical_record(1, b"hello");
        truncated[4..6].copy_from_slice(&50u16.to_le_bytes());
        assert!(read_log(&truncated).is_empty());
    }

    #[test]
    fn decodes_chromium_write_batches() {
        let mut values = BTreeMap::new();
        let payload = batch(&[
            put("jssandbox:settings.v1", &text_value("{}")),
            put("jssandbox:tab.v2", &text_value("tab")),
            put("other:key", &text_value("ignore")),
        ]);
        apply_batch(&payload, &mut values);
        assert_eq!(
            values.get("jssandbox:settings.v1").map(String::as_str),
            Some("{}")
        );
        assert_eq!(
            values.get("jssandbox:tab.v2").map(String::as_str),
            Some("tab")
        );
        assert!(!values.contains_key("other:key"));

        apply_batch(&batch(&[delete("jssandbox:tab.v2")]), &mut values);
        assert!(!values.contains_key("jssandbox:tab.v2"));
        assert_eq!(values.len(), 1);
    }

    #[test]
    fn imports_jssandbox_keys_from_electron_log_once() {
        let temp = tempfile::tempdir().unwrap();
        let directory = temp.path().join("Local Storage").join("leveldb");
        fs::create_dir_all(&directory).unwrap();
        let payload = batch(&[
            put("jssandbox:settings.v1", &text_value("{}")),
            put("other:key", &text_value("ignored")),
        ]);
        fs::write(directory.join("000001.log"), physical_record(1, &payload)).unwrap();

        let values = take_electron_local_storage(temp.path());
        assert_eq!(values.len(), 1);
        assert_eq!(
            values.get("jssandbox:settings.v1").map(String::as_str),
            Some("{}")
        );
        assert!(temp.path().join(".electron-migration-v1").is_file());
        assert!(take_electron_local_storage(temp.path()).is_empty());
    }
}
