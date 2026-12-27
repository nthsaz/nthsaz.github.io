#!/usr/bin/env bash
# Installs the APK on a virtual phone, opens the game, walks and goes back, and fails if it closes or draws nothing.
# bash scripts/smoke-android.sh <apk> [folder for the screenshots]     Needs the Android SDK and KVM.
set -euo pipefail
apk=$1 out=${2:-.} app=io.github.nthsaz.ultimodobre image="system-images;android-34;google_apis;x86_64"
sdk=${ANDROID_HOME:?} && export PATH="$sdk/cmdline-tools/latest/bin:$sdk/platform-tools:$sdk/emulator:$PATH"
export ANDROID_AVD_HOME=${ANDROID_AVD_HOME:-$HOME/.android/avd} && mkdir -p "$ANDROID_AVD_HOME" "$out"
fail() { echo "::error title=Android::$1"; adb logcat -d -t 200 '*:E' || true; exit 1; }

yes 2>/dev/null | sdkmanager --install "$image" emulator platform-tools >/dev/null || true
echo no | avdmanager create avd --force -n teste -k "$image" -d pixel_6
emulator -avd teste -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 4096 -cores 4 >"$out/emulator.log" 2>&1 &
trap 'adb emu kill >/dev/null 2>&1 || true' EXIT
timeout 300 bash -c 'adb wait-for-device; until [ "$(adb shell getprop sys.boot_completed | tr -d "\r")" = 1 ]; do sleep 2; done' || fail 'the virtual phone did not start'
adb shell wm dismiss-keyguard; adb shell settings put secure immersive_mode_confirmations confirmed
# On a phone that has just been switched on, Google Play services update and restart, and Android closes every app that was using them.
adb shell pm disable-user --user 0 com.google.android.gms >/dev/null

adb install "$apk"
adb shell am start -W -n $app/.MainActivity
# An empty screen is a picture of a few kilobytes. The title is drawn when it weighs much more than that.
picture() { adb exec-out screencap -p >"$out/$1.png"; stat -c %s "$out/$1.png"; }
alive() { adb shell pidof $app >/dev/null || fail "the app closed: $1"; }
size=0; for _ in $(seq 40); do sleep 3; alive 'opening'; size=$(picture android-1-titulo); [ "$size" -gt 400000 ] && break; done
[ "$size" -gt 400000 ] || fail "the title was never drawn ($size bytes)"
read -r w h < <(adb shell wm size | tail -1 | grep -oE '[0-9]+x[0-9]+' | tr x ' '); if [ "$w" -lt "$h" ]; then t=$w; w=$h; h=$t; fi # lying down
adb shell input keyevent KEYCODE_ENTER; sleep 20; alive 'new journey'; picture android-2-jornada
adb shell input touchscreen swipe $((w * 16 / 100)) $((h * 70 / 100)) $((w * 16 / 100)) $((h * 45 / 100)) 6000; sleep 4; alive 'walking'; picture android-3-andar
adb shell input keyevent KEYCODE_BACK; sleep 5; alive 'back button'; picture android-4-voltar
cmp -s "$out/android-2-jornada.png" "$out/android-3-andar.png" && fail 'nothing moved'
adb logcat -d | grep -E "Process: $app|ANR in $app|Killing [0-9]+:$app" && fail 'the system stopped the game'
echo "::notice title=Android::title $size bytes, screen ${w}x$h, $(adb shell dumpsys package com.google.android.webview | grep -m1 versionName | tr -d ' ')"
