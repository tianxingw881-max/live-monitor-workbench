#!/bin/zsh
set -euo pipefail

root="${0:A:h}"
output="$root/dist/直播录制台.app"
resources="$output/Contents/Resources"
browser_version="158.0.8127.107"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if [[ -n "${CHROME_FOR_TESTING_APP:-}" ]]; then
  browser_app="$CHROME_FOR_TESTING_APP"
  [[ -d "$browser_app" ]] || { print -u2 "找不到浏览器：$browser_app"; exit 1; }
else
  archive="$work/chrome.zip"
  url="https://storage.googleapis.com/chrome-for-testing-public/$browser_version/mac-arm64/chrome-mac-arm64.zip"
  curl -fL --retry 3 "$url" -o "$archive"
  unzip -q "$archive" -d "$work"
  browser_app="$work/chrome-mac-arm64/Google Chrome for Testing.app"
fi

mkdir -p "$resources/chrome-mac-arm64" "$resources/extension" "$output/Contents/MacOS"
ditto "$browser_app" "$resources/chrome-mac-arm64/Google Chrome for Testing.app"
for file in manifest.json collector.js dashboard.html dashboard.js style.css popup.html popup.js; do
  cp "$root/$file" "$resources/extension/$file"
done
cp "$root/assets/Recorder.icns" "$resources/Recorder.icns"
swiftc "$root/launcher.swift" -o "$output/Contents/MacOS/launcher"
cat > "$output/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleName</key><string>直播录制台</string>
<key>CFBundleDisplayName</key><string>直播录制台</string>
<key>CFBundleIdentifier</key><string>local.codex.live-recorder</string>
<key>CFBundleExecutable</key><string>launcher</string>
<key>CFBundleIconFile</key><string>Recorder</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.1</string>
<key>CFBundleVersion</key><string>1.1.0</string>
<key>LSUIElement</key><true/>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
echo "已生成：$output"
