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

# La firma en la nube de Xcode escribe mal los acentos del titular y Apple la rechaza.
# Con un certificado Apple Distribution en este Mac (Xcode > Settings > Accounts > Manage Certificates) no pasa.
check_signature() {
  rm -rf "$out/revision" && mkdir -p "$out/revision"
  unzip -qo "$out/listo/App.ipa" -d "$out/revision"
  app="$out/revision/Payload/App.app"
  for part in "$app"/Frameworks/*.framework "$app"/PlugIns/*.appex "$app"/Watch/*.app/PlugIns/*.appex "$app"/Watch/*.app "$app"; do
    if ! result="$(codesign --verify --strict -vv "$part" 2>&1)" || ! echo "$result" | grep -q "satisfies its Designated Requirement"; then
      echo "Firma inválida en $(basename "$part"): Apple la rechazaría." >&2; echo "$result" >&2; return 1
    fi
  done
  echo "Firma correcta en todas las partes."
}

if [ "${1:-}" = "subir" ]; then
  [ -d "$archive" ] || { echo "Primero prepara el archivo, sin 'subir'." >&2; exit 1; }
  rm -rf "$out/listo"
  options export
  xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$out/export.plist" -exportPath "$out/listo" -allowProvisioningUpdates
  check_signature
  options upload
  xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$out/upload.plist" -exportPath "$out/subida" -allowProvisioningUpdates
  exit 0
fi

mkdir -p "$out"
export VITE_API_BASE_URL=https://api.vitamate.mx VITE_APNS_ENVIRONMENT=production VITE_PRO_URL=https://pro.vitamate.mx
node_modules/.bin/tsc --noEmit
node_modules/.bin/vite build --mode ios
node_modules/.bin/cap sync ios
xcodebuild -quiet -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -destination "generic/platform=iOS" -derivedDataPath "$out/datos" -archivePath "$archive" \
  -allowProvisioningUpdates archive
options export
xcodebuild -exportArchive -archivePath "$archive" -exportOptionsPlist "$out/export.plist" -exportPath "$out/listo" -allowProvisioningUpdates
check_signature
echo "Listo: $out/listo"
