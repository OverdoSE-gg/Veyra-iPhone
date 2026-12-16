#!/bin/bash
# Build an unsigned ARM64 IPA on a Mac without shipping any Apple credentials.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ "$(uname -s)" != Darwin ]; then
 echo "Для создания IPA нужна macOS с Xcode. Можно запустить workflow iPhone." >&2
 exit 1
fi
for tool in xcodebuild rustup cargo node npm; do command -v "$tool" >/dev/null || { echo "Не найден $tool" >&2; exit 1; }; done
xcrun --sdk iphoneos --show-sdk-version
rustup target add aarch64-apple-ios
npm ci --no-audit --no-fund
if ! compgen -G "src-tauri/gen/apple/*.xcodeproj" >/dev/null; then
 npm run tauri -- ios init --ci
fi
touch_marker=$(mktemp)
trap 'rm -f "$touch_marker"' EXIT
npm run tauri -- ios build --ci --no-sign
ipa=$(find src-tauri/gen/apple -name '*.ipa' -newer "$touch_marker" -type f -print -quit)
if [[ -z "$ipa" ]]; then echo "Нет свежей IPA. Проверьте путь в выводе Tauri." >&2;exit 1;fi
unzip -tq "$ipa"
python3 - "$ipa" <<'PY'
import zipfile,plistlib,sys
with zipfile.ZipFile(sys.argv[1]) as z:
    name=next(p for p in z.namelist() if p.startswith("Payload/") and p.endswith(".app/Info.plist") and p.count("/")==2)
    meta=plistlib.loads(z.read(name))
    assert meta["CFBundleIdentifier"]=="app.veyra.mobile", meta['CFBundleIdentifier']
    assert 'audio' in meta["UIBackgroundModes"]
    assert 'iPhoneOS' in meta['CFBundleSupportedPlatforms']
    assert z.getinfo(name.rsplit("/",1)[0]+"/"+meta["CFBundleExecutable"]).file_size>0
PY
mkdir -p release
cp "$ipa" release/Veyra-iPhone-unsigned.ipa
shasum -a 256 release/Veyra-iPhone-unsigned.ipa
