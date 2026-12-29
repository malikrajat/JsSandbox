# Release, Signing, and Provenance Checklist

This document describes the release process and records what is currently
automated versus what still requires manual action. It is intentionally honest
about unverified platforms and unsigned artifacts.

## Supported Platform Matrix (current evidence)

| Platform | Build | Automated tests | Runtime / E2E | Notes |
| --- | --- | --- | --- | --- |
| Windows x64 | `npm run dist:win` (local verified builds) | CI Linux/Windows jobs: typecheck, JS/Rust tests, clippy, smoke | E2E checks run locally on Windows only | Primary target; `npm run smoke` and `preview-isolation` verified against debug build |
| Linux x64 | `cargo check`, Tauri build requires system libraries listed in CI | CI job runs typecheck, unit tests, clippy | Not covered by E2E checks | System WebKitGTK/GTK runtime required |
| macOS (x64 / arm64 / universal) | `npm run dist:mac` script exists | CI macOS job added for typecheck/tests/clippy | Never built, signed, or notarized in this repository's verification | CI job has not yet been observed green |
| Older Linux distributions | Not verified | Not verified | Not verified | glibc/musl minimum not declared; test on target distro before claiming support |
| ARM64 (Linux/Windows/macOS) | Scripts contain arch branches, no verified artifacts | Not verified | Not verified | Build natively or cross-compile with matching Node/esbuild sidecars |

## Pre-Release Gates

Run on a clean checkout with a clean working tree:

```bash
npm ci
npm run check:versions
npm run lint
npm test
npm run test:rust
npm run check:instrumentation
npm audit --audit-level=high
cargo audit --file src-tauri/Cargo.lock
```

Then build and smoke-test the target platform:

```bash
npm run build:debug
npm run smoke
npm run check -- versions compiler-instrumentation browser roadmap-p0 proof-wave growth-wave preview-isolation
```

For packaged builds (Windows debug/release harness):

```bash
npm run build
npm run check:packaged
```

## Versioning and Tagging

1. Update the version in every location checked by `scripts/check-versions.mjs`:
   `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`,
   `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, `README.md`, `LICENSE`,
   `docs/update-feed.example.json`, and `scripts/build-engine.mjs` / generated
   engine manifest.
2. Move `CHANGELOG.md` `[Unreleased]` entries under the new version heading
   with the release date and update the comparison links.
3. Commit the release changes, create a signed tag (`vX.Y.Z`), and push the tag
   with branch protection enabled. Release workflow permissions should stay at
   `contents: read` except for the publish job.
4. Re-run `npm run check:versions` and confirm the version is consistent.

> Note: the current working tree may contain a version bump that has not been
> committed or tagged. Release commits and tags are intentionally left to the
> maintainer.

## Build Artifacts and Signing

- **Windows:** `npm run dist:win` (or `dist:win:offline` for the offline
  installer). Sign the NSIS installer and executable with an Authenticode
  certificate and timestamp the signature before publishing. Unsigned
  installers trigger SmartScreen warnings; do not claim they are verified.
- **macOS:** `npm run dist:mac` produces the DMG. Sign with a Developer ID
  Application certificate, harden/notarize the app, staple the notarization
  ticket, and verify with `spctl --assess` and `codesign --verify --deep
  --strict`. None of this is configured in the repository yet.
- **Linux:** `npm run dist:linux` produces AppImage, deb, and rpm bundles.
  Checksums and optional package signatures (GPG for rpm/deb repositories)
  should be published alongside the artifacts.
- **Checksums:** publish `SHA256SUMS` (or per-asset `.sha256` files) for every
  released artifact and publish them in the same trusted release channel as
  the installer. The in-app updater requires HTTPS plus a matching SHA-256
  before launching a Windows installer; checksums are not code signatures, so
  release-channel trust (HTTPS/GitHub release) remains part of the trust
  boundary.

## SBOM and Provenance

- Generate the release SBOM bundle with the repository script:

  ```bash
  npm run sbom -- sbom <platform-label>
  ```

  This writes `npm-<platform>.cdx.json` (CycloneDX via npm's built-in SBOM
  generator), `rust-metadata-<platform>.json` (`cargo metadata --locked`), and
  `manifest-<platform>.json` (tool versions and file list) into `sbom/`.
- For a dedicated Rust CycloneDX document, install `cargo-cyclonedx` separately
  and archive its output alongside the metadata file.
- Publish SBOMs with the release assets or attach them to the release record.
- `.github/workflows/release.yml` builds unsigned installers, SBOMs and
  `SHA256SUMS` on `v*` tags (and supports manual `workflow_dispatch` runs);
  add signing/notarization steps before publishing signed production releases.
  Consider GitHub artifact attestations / Sigstore provenance for built
  installers in a future iteration.

## Update Feed

- GitHub releases are the default source; a custom JSON feed (HTTPS only) can
  be set via Settings → Advanced or `JSSANDBOX_UPDATE_FEED`.
- The feed format example is in `docs/update-feed.example.json`. Include
  `version`, an HTTPS `url` ending in `.exe` on Windows for auto-install, and
  the exact `sha256`.
- Bump the feed only after signing/checksumming the artifact and verifying a
  clean install and upgrade on each claimed platform.

## Rollback and Recovery

- Keep the previous release and checksums available; never reuse a version
  number.
- If an update is faulty, publish a new higher version rather than mutating an
  existing tag/asset. Remove a bad release from auto-update feeds but keep the
  artifact accessible if users already downloaded it.
- `JSSANDBOX_ALLOW_INSECURE_UPDATES=1` is for local testing only and must never
  be set in production or documented as a valid end-user workaround.

## Remaining Release Debt

- No code-signing or notarization is configured; `release.yml` produces
  unsigned installers, SBOMs and checksums and attaches them to tag releases.
- Release-workflow runs on GitHub-hosted runners have not been recorded yet;
  the release build commands were exercised locally on Windows only.
- macOS and Linux builds have not been run and validated end-to-end in this
  repository's recorded verification.
- Linux keyring transitive crates (`zbus_names`, `zvariant`,
  `zvariant_derive`) have unmaintained advisories recorded in
  `.cargo/audit.toml`; revisit replacements at the next dependency review.
