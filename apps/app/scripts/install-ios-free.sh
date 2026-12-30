#!/bin/sh
# Instala VITAMATE con una cuenta Apple gratuita (Personal Team).
# Omite Push remoto y Associated Domains, que Apple no permite sin membresía.
# El perfil gratuito vence a los 7 días: vuelve a ejecutar este script.
#
# Uso: sh scripts/install-ios-free.sh UDID_DEL_IPHONE [OTRO_UDID...]
# Compila una vez e instala en todos a la vez. Sin cable funciona si el iPhone
# ya está emparejado, desbloqueado y en la misma red Wi-Fi que la Mac.
# Opcional: VITE_API_BASE_URL=https://otro-servicio.onrender.com
set -eu

if [ "${1:-}" = "--" ]; then shift; fi
device_id="${1:?Uso: pnpm --filter vitamate-app native:install:ios:free -- UDID_DEL_IPHONE}"
script_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
app_dir="$(dirname "$script_dir")"
build_dir="$app_dir/.build/ios-free"
entitlements="$build_dir/App.free.entitlements"
cd "$app_dir"

export VITE_API_BASE_URL="${VITE_API_BASE_URL:-https://api.vitamate.mx}"
export VITE_APNS_ENVIRONMENT=sandbox
case "$VITE_API_BASE_URL" in
  https://*) ;;
  *) echo "VITE_API_BASE_URL debe usar https:// (iOS bloquea http)." >&2; exit 1 ;;
esac

mkdir -p "$build_dir"
cp ios/App/App/App.entitlements "$entitlements"
/usr/libexec/PlistBuddy -c 'Delete :aps-environment' "$entitlements"
/usr/libexec/PlistBuddy -c 'Delete :com.apple.developer.associated-domains' "$entitlements"

node_modules/.bin/tsc --noEmit
node_modules/.bin/vite build --mode ios
node_modules/.bin/cap sync ios
xcodebuild -quiet -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination "id=$device_id" -derivedDataPath "$build_dir" \
  -allowProvisioningUpdates -allowProvisioningDeviceRegistration \
  VITAMATE_ENTITLEMENTS="$entitlements" build

app="$build_dir/Build/Products/Debug-iphoneos/App.app"
install_on() {
  log="$build_dir/install-$1.log"
  for attempt in 1 2 3 4; do
    if xcrun devicectl device install app --device "$1" "$app" >"$log" 2>&1; then
      echo "Instalada en $1"
      xcrun devicectl device process launch --device "$1" --terminate-existing mx.vitamate.app >>"$log" 2>&1 || echo "Ábrela a mano en $1 (¿está bloqueado?)."
      return 0
    fi
    [ "$attempt" = 4 ] || sleep 8
  done
  echo "NO se instaló en $1. Desbloquéalo y conéctalo por cable o a la misma red Wi-Fi." >&2
  tail -2 "$log" >&2
  return 1
}

pids=""
for id in "$@"; do install_on "$id" & pids="$pids $!"; done
status=0
for pid in $pids; do wait "$pid" || status=1; done
exit "$status"
