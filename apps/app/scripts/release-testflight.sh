#!/bin/sh
# Prepara VITAMATE para TestFlight, con los avisos push de producción.
#
# Uso: sh scripts/release-testflight.sh          compila, firma y deja el archivo listo
#      sh scripts/release-testflight.sh subir    sube a App Store Connect el último archivo preparado
# Antes de cada subida, CURRENT_PROJECT_VERSION debe aumentar.
set -eu
script_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
cd "$(dirname "$script_dir")"
out=".build/testflight"
archive="$out/VITAMATE.xcarchive"

options() {
  cat > "$out/$1.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>$1</string>
<key>teamID</key><string>L297395L2V</string>
<key>signingStyle</key><string>automatic</string>
<key>manageAppVersionAndBuildNumber</key><false/>
<key>uploadSymbols</key><true/>
</dict></plist>
PLIST
}

if [ "${1:-}" = "subir" ]; then
  [ -d "$archive" ] || { echo "Primero prepara el archivo, sin 'subir'." >&2; exit 1; }
  options upload
  xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$out/upload.plist" -exportPath "$out/subida" -allowProvisioningUpdates
  exit 0
fi

mkdir -p "$out"
export VITE_API_BASE_URL=https://api.vitamate.mx VITE_APNS_ENVIRONMENT=production
node_modules/.bin/tsc --noEmit
node_modules/.bin/vite build --mode ios
node_modules/.bin/cap sync ios
xcodebuild -quiet -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination "generic/platform=iOS" -derivedDataPath "$out/datos" -archivePath "$archive" \
  -allowProvisioningUpdates archive
options export
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$out/export.plist" -exportPath "$out/listo" -allowProvisioningUpdates
echo "Listo: $out/listo"
