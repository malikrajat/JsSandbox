use std::collections::{BTreeMap, BTreeSet, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use regex::Regex;
use serde_json::Value;

use crate::models::{TypeBundle, TypeFile, TypeRequest};

const MAX_FILES: usize = 600;
const MAX_BYTES: usize = 12_000_000;
const MAX_FILE_BYTES: u64 = 2_000_000;
const MAX_DEPTH: usize = 16;
const MAX_TOP_LEVEL_IMPORTS: usize = 30;

const BUILTINS: &[&str] = &[
    "_http_agent",
    "_http_client",
    "_http_common",
    "_http_incoming",
    "_http_outgoing",
    "_http_server",
    "_stream_duplex",
    "_stream_passthrough",
    "_stream_readable",
    "_stream_transform",
    "_stream_wrap",
    "_stream_writable",
    "_tls_common",
    "_tls_wrap",
    "assert",
    "assert/strict",
    "async_hooks",
    "buffer",
    "child_process",
    "cluster",
    "console",
    "constants",
    "crypto",
    "dgram",
    "diagnostics_channel",
    "dns",
    "dns/promises",
    "domain",
    "events",
    "fs",
    "fs/promises",
    "http",
    "http2",
    "https",
    "inspector",
    "inspector/promises",
    "module",
    "net",
    "os",
    "path",
    "path/posix",
    "path/win32",
    "perf_hooks",
    "process",
    "punycode",
    "querystring",
    "readline",
    "readline/promises",
    "repl",
    "stream",
    "stream/consumers",
    "stream/promises",
    "stream/web",
    "string_decoder",
    "sys",
    "timers",
    "timers/promises",
    "tls",
    "trace_events",
    "tty",
    "url",
    "util",
    "util/types",
    "v8",
    "vm",
    "wasi",
    "worker_threads",
    "zlib",
    "node:sea",
    "node:sqlite",
    "node:test",
    "node:test/reporters",
];

#[derive(Clone)]
struct PackageLocation {
    import_name: String,
    dir: PathBuf,
    version: String,
}

struct TypeContext {
    roots: Vec<PathBuf>,
    files: BTreeMap<String, TypeFile>,
    packages: BTreeSet<String>,
    missing: BTreeSet<String>,
    visited_files: HashSet<PathBuf>,
    visited_packages: HashSet<String>,
    bytes: usize,
    truncated: bool,
}

fn patterns() -> &'static Vec<Regex> {
    static PATTERNS: OnceLock<Vec<Regex>> = OnceLock::new();
    PATTERNS.get_or_init(|| {
        [
            r#"(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]"#,
            r#"\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)"#,
            r#"\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)"#,
        ]
        .iter()
        .map(|pattern| Regex::new(pattern).expect("valid type reference pattern"))
        .collect()
    })
}

fn is_builtin(name: &str) -> bool {
    BUILTINS.contains(&name) || name == "node" || name.starts_with("node:")
}

fn to_posix(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

fn normalize_path(path: &Path) -> PathBuf {
    use std::path::Component;

    let mut result = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                result.pop();
            }
            other => result.push(other.as_os_str()),
        }
    }
    if result.as_os_str().is_empty() {
        path.to_path_buf()
    } else {
        result
    }
}

fn extract_specifiers(code: &str) -> Vec<String> {
    let mut found = Vec::new();
    let mut seen = HashSet::new();
    for pattern in patterns() {
        for captures in pattern.captures_iter(code) {
            if let Some(specifier) = captures.get(1).map(|value| value.as_str().trim()) {
                if !specifier.is_empty() && seen.insert(specifier.to_string()) {
                    found.push(specifier.to_string());
                }
            }
        }
    }
    found
}

fn is_valid_package_segment(segment: &str) -> bool {
    !segment.is_empty()
        && segment != "."
        && segment != ".."
        && segment.chars().all(|character| {
            character.is_ascii_alphanumeric() || matches!(character, '.' | '_' | '~' | '-')
        })
}

fn package_name_from_specifier(specifier: &str) -> Option<String> {
    if specifier.is_empty() || specifier.starts_with('.') || specifier.starts_with('/') {
        return None;
    }
    if specifier.contains(':') || specifier.contains('\\') || specifier.contains('\0') {
        return None;
    }
    let name = if specifier.starts_with('@') {
        let parts = specifier.split('/').collect::<Vec<_>>();
        if parts.len() >= 2
            && is_valid_package_segment(&parts[0][1..])
            && is_valid_package_segment(parts[1])
        {
            format!("{}/{}", parts[0], parts[1])
        } else {
            return None;
        }
    } else {
        let name = specifier.split('/').next()?;
        if !is_valid_package_segment(name) {
            return None;
        }
        name.to_string()
    };
    (name.len() <= 214).then_some(name)
}

fn subpath_from_specifier(specifier: &str) -> String {
    let Some(name) = package_name_from_specifier(specifier) else {
        return String::new();
    };
    if specifier.len() > name.len() {
        specifier[name.len() + 1..].to_string()
    } else {
        String::new()
    }
}

fn types_package_name(name: &str) -> String {
    if let Some(name) = name.strip_prefix('@') {
        format!("@types/{}", name.replacen('/', "__", 1))
    } else {
        format!("@types/{name}")
    }
}

fn read_json(path: &Path) -> Option<Value> {
    let raw = fs::read_to_string(path).ok()?;
    let parsed = serde_json::from_str::<Value>(&raw).ok()?;
    parsed.is_object().then_some(parsed)
}

fn is_declaration(path: &Path) -> bool {
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("")
        .to_lowercase();
    name.ends_with(".d.ts")
        || name.ends_with(".d.mts")
        || name.ends_with(".d.cts")
        || name.ends_with(".ts")
        || name.ends_with(".tsx")
}

fn with_suffix(base: &Path, suffix: &str) -> PathBuf {
    let mut value = base.as_os_str().to_os_string();
    value.push(suffix);
    PathBuf::from(value)
}

fn resolve_file_candidate(base: &Path) -> Option<PathBuf> {
    let base = normalize_path(base);
    let mut candidates = Vec::new();
    if is_declaration(&base) {
        candidates.push(base.to_path_buf());
    }
    candidates.push(with_suffix(&base, ".d.ts"));
    candidates.push(with_suffix(&base, ".d.mts"));
    candidates.push(with_suffix(&base, ".d.cts"));
    candidates.push(with_suffix(&base, ".ts"));

    match base.extension().and_then(|value| value.to_str()) {
        Some("js") => candidates.push(base.with_extension("d.ts")),
        Some("mjs") => candidates.push(base.with_extension("d.mts")),
        Some("cjs") => candidates.push(base.with_extension("d.cts")),
        _ => {}
    }

    candidates.push(base.join("index.d.ts"));
    candidates.push(base.join("index.d.mts"));
    candidates.push(base.join("index.d.cts"));

    candidates
        .into_iter()
        .map(|candidate| normalize_path(&candidate))
        .find(|candidate| is_declaration(candidate) && candidate.is_file())
}

fn resolve_export_conditions(value: &Value) -> Option<String> {
    match value {
        Value::String(target) => Some(target.clone()),
        Value::Array(items) => items.iter().find_map(resolve_export_conditions),
        Value::Object(record) => {
            for condition in ["types", "import", "require", "node", "browser", "default"] {
                if let Some(value) = record.get(condition) {
                    if let Some(target) = resolve_export_conditions(value) {
                        return Some(target);
                    }
                }
            }
            None
        }
        _ => None,
    }
}

fn export_target(package: &Value, subpath: &str) -> Option<String> {
    let exports = package.get("exports")?;
    if subpath.is_empty() {
        return match exports {
            Value::String(_) | Value::Array(_) => resolve_export_conditions(exports),
            Value::Object(record) => {
                if let Some(entry) = record.get(".") {
                    resolve_export_conditions(entry)
                } else if !record.keys().any(|key| key.starts_with('.')) {
                    resolve_export_conditions(exports)
                } else {
                    None
                }
            }
            _ => None,
        };
    }

    let record = exports.as_object()?;
    let entry = record.get(&format!("./{subpath}"))?;
    resolve_export_conditions(entry)
}

fn resolve_types_entry(package_dir: &Path, subpath: &str) -> Option<PathBuf> {
    let root = normalize_path(package_dir);
    let package = read_json(&root.join("package.json"));
    let mut candidates: Vec<PathBuf> = Vec::new();
    let mut push_candidate = |base: &Path, target: &str| {
        let target_path = Path::new(target);
        if target.is_empty() || target_path.is_absolute() {
            return;
        }
        let candidate = normalize_path(&base.join(target_path));
        if candidate.starts_with(&root) {
            candidates.push(candidate);
        }
    };

    if !subpath.is_empty() {
        if subpath.contains('\\') || subpath.contains('\0') {
            return None;
        }
        if let Some(package) = &package {
            if let Some(target) = export_target(package, subpath) {
                push_candidate(&root, &target);
            }
        }
        push_candidate(&root, subpath);
    } else {
        if let Some(package) = &package {
            if let Some(types) = package.get("types").and_then(Value::as_str) {
                push_candidate(&root, types);
            }
            if let Some(types) = package.get("typings").and_then(Value::as_str) {
                push_candidate(&root, types);
            }
            if let Some(target) = export_target(package, "") {
                push_candidate(&root, &target);
            }
        }
        push_candidate(&root, "index");
    }

    candidates
        .into_iter()
        .find_map(|candidate| resolve_file_candidate(&candidate))
}

fn locate_package_types(
    import_name: &str,
    roots: &[PathBuf],
    subpath: &str,
) -> Option<PackageLocation> {
    let mut candidates: Vec<(PathBuf, String)> = Vec::new();

    for root in roots {
        let direct = root.join(import_name.replace('/', std::path::MAIN_SEPARATOR_STR));
        if direct.is_dir() {
            let version = read_json(&direct.join("package.json"))
                .and_then(|package| {
                    package
                        .get("version")
                        .and_then(Value::as_str)
                        .map(str::to_string)
                })
                .unwrap_or_else(|| "0.0.0".to_string());
            candidates.push((direct, version));
        }
    }

    let types_name = types_package_name(import_name);
    let types_directory = types_name.trim_start_matches("@types/");
    for root in roots {
        let types_dir = root.join("@types").join(types_directory);
        if types_dir.is_dir() {
            let version = read_json(&types_dir.join("package.json"))
                .and_then(|package| {
                    package
                        .get("version")
                        .and_then(Value::as_str)
                        .map(str::to_string)
                })
                .unwrap_or_else(|| "0.0.0".to_string());
            candidates.push((types_dir, version));
        }
    }

    for (dir, version) in candidates {
        if resolve_types_entry(&dir, subpath).is_some() {
            return Some(PackageLocation {
                import_name: import_name.to_string(),
                dir,
                version,
            });
        }
    }
    None
}

fn virtual_root(import_name: &str) -> String {
    format!("file:///jssandbox/node_modules/{import_name}")
}

fn virtual_file(import_name: &str, package_dir: &Path, file: &Path) -> Option<String> {
    let relative = file.strip_prefix(package_dir).ok()?;
    if relative.as_os_str().is_empty() {
        return None;
    }
    let relative = to_posix(relative);
    if relative.starts_with("../") {
        return None;
    }
    Some(format!("{}/{}", virtual_root(import_name), relative))
}

fn add_virtual_file(
    context: &mut TypeContext,
    package: &PackageLocation,
    absolute_path: &Path,
    content: String,
) -> Option<String> {
    let path = virtual_file(&package.import_name, &package.dir, absolute_path)?;
    context.files.insert(
        path.clone(),
        TypeFile {
            path: path.clone(),
            content,
        },
    );
    Some(path)
}

fn add_package_json(context: &mut TypeContext, package: &PackageLocation, entry_file: &Path) {
    let path = format!("{}/package.json", virtual_root(&package.import_name));
    if context.files.contains_key(&path) {
        return;
    }
    let Ok(relative) = entry_file.strip_prefix(&package.dir) else {
        return;
    };
    let types = to_posix(relative);
    if types.is_empty() || types.starts_with("../") {
        return;
    }
    let content = serde_json::to_string_pretty(&serde_json::json!({
        "name": package.import_name,
        "version": package.version,
        "types": types,
    }))
    .unwrap_or_default();
    context
        .files
        .insert(path.clone(), TypeFile { path, content });
}

struct FileReferences {
    relative: Vec<String>,
    packages: Vec<String>,
}

fn file_references(content: &str) -> FileReferences {
    let mut relative = Vec::new();
    let mut relative_seen = HashSet::new();
    let mut packages = Vec::new();
    let mut package_seen = HashSet::new();

    let mut add_specifier = |specifier: &str| {
        if specifier.is_empty() {
            return;
        }
        if specifier.starts_with('.') {
            if relative_seen.insert(specifier.to_string()) {
                relative.push(specifier.to_string());
            }
        } else if !specifier.starts_with('/')
            && !specifier.contains(':')
            && !is_builtin(specifier)
            && package_seen.insert(specifier.to_string())
        {
            packages.push(specifier.to_string());
        }
    };

    for pattern in patterns() {
        for captures in pattern.captures_iter(content) {
            if let Some(specifier) = captures.get(1) {
                add_specifier(specifier.as_str().trim());
            }
        }
    }

    if let Ok(path_pattern) = Regex::new(r#"///\s*<reference\s+path=['"]([^'"]+)['"]"#) {
        for captures in path_pattern.captures_iter(content) {
            if let Some(specifier) = captures.get(1) {
                add_specifier(specifier.as_str());
            }
        }
    }

    if let Ok(types_pattern) = Regex::new(r#"///\s*<reference\s+types=['"]([^'"]+)['"]"#) {
        for captures in types_pattern.captures_iter(content) {
            if let Some(name) = captures.get(1).map(|value| value.as_str().trim()) {
                if !name.is_empty()
                    && name != "node"
                    && !is_builtin(name)
                    && package_seen.insert(name.to_string())
                {
                    packages.push(name.to_string());
                }
            }
        }
    }

    FileReferences { relative, packages }
}

fn resolve_relative_type(package_dir: &Path, from_file: &Path, specifier: &str) -> Option<PathBuf> {
    let root = normalize_path(package_dir);
    let base = normalize_path(&normalize_path(
        &from_file
            .parent()
            .unwrap_or_else(|| Path::new("."))
            .join(specifier),
    ));
    if !base.starts_with(&root) {
        return None;
    }
    resolve_file_candidate(&base).filter(|candidate| candidate.starts_with(&root))
}

fn add_type_file(
    context: &mut TypeContext,
    package: &PackageLocation,
    absolute_path: &Path,
    depth: usize,
) {
    if context.files.len() >= MAX_FILES || context.bytes >= MAX_BYTES {
        context.truncated = true;
        return;
    }
    let package_root = normalize_path(&package.dir);
    if !normalize_path(absolute_path).starts_with(&package_root) {
        return;
    }
    if context.visited_files.contains(absolute_path) {
        return;
    }
    context.visited_files.insert(absolute_path.to_path_buf());

    let Ok(metadata) = fs::metadata(absolute_path) else {
        return;
    };
    if !metadata.is_file() {
        return;
    }
    if metadata.len() > MAX_FILE_BYTES {
        context.truncated = true;
        return;
    }
    let Ok(content) = fs::read_to_string(absolute_path) else {
        return;
    };

    context.bytes += content.len();
    if add_virtual_file(context, package, absolute_path, content.clone()).is_none() {
        return;
    }

    if depth >= MAX_DEPTH {
        context.truncated = true;
        return;
    }

    let references = file_references(&content);
    for relative in references.relative {
        if let Some(resolved) = resolve_relative_type(&package.dir, absolute_path, &relative) {
            add_type_file(context, package, &resolved, depth + 1);
        }
    }

    for dependency in references.packages {
        add_package(context, &dependency, depth + 1, false);
    }
}

fn add_package(context: &mut TypeContext, specifier: &str, depth: usize, top_level: bool) {
    let Some(name) = package_name_from_specifier(specifier) else {
        return;
    };
    if is_builtin(&name) {
        return;
    }
    if depth > MAX_DEPTH {
        context.truncated = true;
        return;
    }

    let subpath = subpath_from_specifier(specifier);
    let key = format!("{name}|{subpath}");
    if !context.visited_packages.insert(key) {
        return;
    }

    let Some(location) = locate_package_types(&name, &context.roots, &subpath) else {
        if top_level {
            context.missing.insert(name);
        }
        return;
    };

    if top_level {
        context.packages.insert(name);
    }

    if let Some(root_entry) = resolve_types_entry(&location.dir, "") {
        add_package_json(context, &location, &root_entry);
        add_type_file(context, &location, &root_entry, depth);
    }

    if !subpath.is_empty() {
        if let Some(entry) = resolve_types_entry(&location.dir, &subpath) {
            add_type_file(context, &location, &entry, depth);
        } else if top_level {
            context.missing.insert(location.import_name);
        }
    }
}

pub fn load(request: &TypeRequest, fallback_roots: &[PathBuf]) -> TypeBundle {
    if request.cwd.is_empty() || request.code.is_empty() {
        return TypeBundle::empty();
    }

    let workspace_modules = Path::new(&request.cwd).join("node_modules");
    let mut roots = vec![workspace_modules];
    for root in fallback_roots {
        if !root.as_os_str().is_empty() && !roots.contains(root) {
            roots.push(root.clone());
        }
    }

    let mut context = TypeContext {
        roots,
        files: BTreeMap::new(),
        packages: BTreeSet::new(),
        missing: BTreeSet::new(),
        visited_files: HashSet::new(),
        visited_packages: HashSet::new(),
        bytes: 0,
        truncated: false,
    };

    for specifier in extract_specifiers(&request.code)
        .into_iter()
        .take(MAX_TOP_LEVEL_IMPORTS)
    {
        add_package(&mut context, &specifier, 0, true);
    }

    TypeBundle {
        files: context.files.into_values().collect(),
        packages: context.packages.into_iter().collect(),
        missing: context.missing.into_iter().collect(),
        truncated: context.truncated,
    }
}

#[cfg(test)]
mod tests {
    use super::{
        export_target, extract_specifiers, load, locate_package_types, package_name_from_specifier,
        resolve_types_entry, subpath_from_specifier, types_package_name,
    };
    use crate::models::TypeRequest;
    use serde_json::json;
    use std::fs;

    #[test]
    fn rejects_package_names_and_targets_that_escape_the_package_root() {
        assert_eq!(package_name_from_specifier("foo\\..\\bar"), None);
        assert_eq!(package_name_from_specifier("../foo"), None);
        assert_eq!(package_name_from_specifier("@scope/../x"), None);
        assert_eq!(package_name_from_specifier("foo\nbar"), None);
        assert_eq!(
            package_name_from_specifier("zod/v3"),
            Some("zod".to_string())
        );
        assert_eq!(
            package_name_from_specifier("@scope/pkg/sub"),
            Some("@scope/pkg".to_string())
        );

        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        fs::write(root.join("secret.d.ts"), "declare const leaked: string;\n").unwrap();
        let package_dir = root.join("pkg");
        fs::create_dir_all(&package_dir).unwrap();
        fs::write(
            package_dir.join("package.json"),
            r#"{"name":"pkg","types":"../secret.d.ts","exports":{".":{"types":"../secret.d.ts"},"./escape":{"types":"../../secret.d.ts"}}}"#,
        )
        .unwrap();
        assert!(resolve_types_entry(&package_dir, "").is_none());
        assert!(resolve_types_entry(&package_dir, "escape").is_none());
        assert!(resolve_types_entry(&package_dir, "../../secret").is_none());
        assert!(resolve_types_entry(&package_dir, "..\\..\\secret").is_none());
    }

    #[test]
    fn load_does_not_follow_declaration_references_outside_the_package() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        fs::write(
            root.join("secret.d.ts"),
            "declare const leaked: string; // TOP_SECRET\n",
        )
        .unwrap();
        let modules = root.join("node_modules");
        let package_dir = modules.join("pkg");
        fs::create_dir_all(&package_dir).unwrap();
        fs::write(
            package_dir.join("package.json"),
            r#"{"name":"pkg","version":"1.0.0","types":"./index.d.ts"}"#,
        )
        .unwrap();
        fs::write(
            package_dir.join("index.d.ts"),
            "/// <reference path=\"../../secret.d.ts\" />\nexport declare const ok: number;\n",
        )
        .unwrap();

        let request = TypeRequest {
            cwd: root.to_string_lossy().to_string(),
            code: "import { ok } from 'pkg'\nimport 'pkg/../../secret'".to_string(),
        };
        let bundle = load(&request, &[]);
        assert!(bundle
            .files
            .iter()
            .any(|file| file.content.contains("export declare const ok")));
        assert!(!bundle
            .files
            .iter()
            .any(|file| file.content.contains("TOP_SECRET") || file.path.contains("secret")));
    }

    #[test]
    fn extracts_unique_import_and_require_specifiers() {
        let code = r#"
            import React from 'react'
            import { z } from 'zod'
            import './styles.css'
            export * from './local'
            const lazy = import('lazy-pkg')
            const cjs = require("left-pad")
            const duplicate = require('zod')
        "#;
        assert_eq!(
            extract_specifiers(code),
            vec![
                "react",
                "zod",
                "./styles.css",
                "./local",
                "lazy-pkg",
                "left-pad",
            ]
        );
        assert!(extract_specifiers("const plain = 1 + 2").is_empty());
    }

    #[test]
    fn parses_package_names_and_subpaths() {
        assert_eq!(package_name_from_specifier("zod"), Some("zod".to_string()));
        assert_eq!(
            package_name_from_specifier("zod/v3"),
            Some("zod".to_string())
        );
        assert_eq!(
            package_name_from_specifier("@scope/pkg/sub/path"),
            Some("@scope/pkg".to_string())
        );
        assert_eq!(package_name_from_specifier("@scope"), None);
        assert_eq!(package_name_from_specifier("./local"), None);
        assert_eq!(package_name_from_specifier("node:fs"), None);
        assert_eq!(subpath_from_specifier("zod/v3"), "v3");
        assert_eq!(subpath_from_specifier("@scope/pkg/sub"), "sub");
        assert_eq!(subpath_from_specifier("zod"), "");
        assert_eq!(types_package_name("zod"), "@types/zod");
        assert_eq!(types_package_name("@scope/pkg"), "@types/scope__pkg");
    }

    #[test]
    fn resolves_export_target_conditions_and_subpaths() {
        let package = json!({
            "exports": {
                ".": { "import": "./dist/index.mjs", "types": "./dist/index.d.ts" },
                "./feature": { "default": "./dist/feature.js" },
                "./array": [{ "node": "./node.js" }, "./fallback.js"],
                "./missing": null
            }
        });
        assert_eq!(
            export_target(&package, "").as_deref(),
            Some("./dist/index.d.ts")
        );
        assert_eq!(
            export_target(&package, "feature").as_deref(),
            Some("./dist/feature.js")
        );
        assert_eq!(
            export_target(&package, "array").as_deref(),
            Some("./node.js")
        );
        assert_eq!(export_target(&package, "missing"), None);
        assert_eq!(export_target(&package, "absent"), None);

        let root_conditions = json!({
            "exports": { "types": "./types.d.ts", "default": "./index.js" }
        });
        assert_eq!(
            export_target(&root_conditions, "").as_deref(),
            Some("./types.d.ts")
        );

        let simple = json!({ "exports": "./index.js" });
        assert_eq!(export_target(&simple, "").as_deref(), Some("./index.js"));
        assert_eq!(export_target(&simple, "sub"), None);
        assert_eq!(export_target(&json!({}), ""), None);
    }

    #[test]
    fn locates_direct_packages_and_types_fallbacks() {
        let temp = tempfile::tempdir().unwrap();
        let modules = temp.path().join("node_modules");

        fs::create_dir_all(modules.join("demo/dist")).unwrap();
        fs::write(
            modules.join("demo/package.json"),
            r#"{"name":"demo","version":"1.2.3","types":"./dist/index.d.ts"}"#,
        )
        .unwrap();
        fs::write(
            modules.join("demo/dist/index.d.ts"),
            "export declare const value: number;\n",
        )
        .unwrap();

        fs::create_dir_all(modules.join("mapped/dist")).unwrap();
        fs::write(
            modules.join("mapped/package.json"),
            r#"{"name":"mapped","version":"2.0.0","exports":{"./extra":{"types":"./dist/extra.d.ts"}}}"#,
        )
        .unwrap();
        fs::write(
            modules.join("mapped/dist/extra.d.ts"),
            "export declare const extra: string;\n",
        )
        .unwrap();

        fs::create_dir_all(modules.join("@types/plain")).unwrap();
        fs::write(
            modules.join("@types/plain/package.json"),
            r#"{"name":"@types/plain","version":"3.0.0"}"#,
        )
        .unwrap();
        fs::write(
            modules.join("@types/plain/index.d.ts"),
            "export declare const plain: boolean;\n",
        )
        .unwrap();

        fs::create_dir_all(modules.join("@types/scope__pkg")).unwrap();
        fs::write(
            modules.join("@types/scope__pkg/package.json"),
            r#"{"name":"@types/scope__pkg","version":"4.0.0"}"#,
        )
        .unwrap();
        fs::write(
            modules.join("@types/scope__pkg/index.d.ts"),
            "export declare const scoped: string;\n",
        )
        .unwrap();

        let roots = vec![modules.clone()];
        let demo = locate_package_types("demo", &roots, "").expect("direct package");
        assert_eq!(demo.import_name, "demo");
        assert_eq!(demo.version, "1.2.3");
        assert_eq!(demo.dir, modules.join("demo"));

        let mapped =
            locate_package_types("mapped", &roots, "extra").expect("subpath export package");
        assert_eq!(mapped.version, "2.0.0");
        assert_eq!(mapped.dir, modules.join("mapped"));

        let plain = locate_package_types("plain", &roots, "").expect("@types fallback");
        assert_eq!(plain.version, "3.0.0");
        assert_eq!(plain.dir, modules.join("@types").join("plain"));

        let scoped = locate_package_types("@scope/pkg", &roots, "").expect("scoped @types");
        assert_eq!(scoped.dir, modules.join("@types").join("scope__pkg"));

        assert!(locate_package_types("missing", &roots, "").is_none());
    }

    #[test]
    fn resolves_root_and_subpath_conditional_exports() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        fs::create_dir_all(root.join("dist")).unwrap();
        fs::write(
            root.join("package.json"),
            r#"{
                "name": "demo",
                "exports": {
                    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.mjs" },
                    "./sub": { "import": "./dist/sub.mjs", "types": "./dist/sub.d.ts" }
                }
            }"#,
        )
        .unwrap();
        fs::write(
            root.join("dist/index.d.ts"),
            "export declare const root: number;\n",
        )
        .unwrap();
        fs::write(
            root.join("dist/sub.d.ts"),
            "export declare const sub: number;\n",
        )
        .unwrap();

        let root_entry = resolve_types_entry(root, "").expect("root export should resolve");
        assert!(root_entry.ends_with("dist/index.d.ts"));

        let sub_entry = resolve_types_entry(root, "sub").expect("subpath export should resolve");
        assert!(sub_entry.ends_with("dist/sub.d.ts"));
    }

    #[test]
    fn resolves_condition_object_root_export() {
        let temp = tempfile::tempdir().unwrap();
        let root = temp.path();
        fs::create_dir_all(root.join("types")).unwrap();
        fs::write(
            root.join("package.json"),
            r#"{
                "name": "demo",
                "exports": { "import": "./dist/index.mjs", "types": "./types/index.d.ts" }
            }"#,
        )
        .unwrap();
        fs::write(
            root.join("types/index.d.ts"),
            "export declare const root: number;\n",
        )
        .unwrap();

        let entry = resolve_types_entry(root, "").expect("root conditions should resolve");
        assert!(entry.ends_with("types/index.d.ts"));
    }
}
