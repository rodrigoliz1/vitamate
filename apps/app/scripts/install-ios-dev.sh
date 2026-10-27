#!/bin/sh
set -eu

if [ "${1:-}" = "--" ]; then shift; fi
device_id="${1:?Uso: pnpm --filter vitamate-app native:install:ios -- UDID_DEL_IPHONE}"
script_dir="$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
app_dir="$(dirname "$script_dir")"
build_dir="$app_dir/.build/ios-dev"
cd "$app_dir"

npm run native:sync:ios
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug \
  -destination "id=$device_id" -derivedDataPath "$build_dir" \
  -allowProvisioningUpdates -allowProvisioningDeviceRegistration build
xcrun devicectl device install app --device "$device_id" "$build_dir/Build/Products/Debug-iphoneos/App.app"
xcrun devicectl device process launch --device "$device_id" --terminate-existing mx.vitamate.app
