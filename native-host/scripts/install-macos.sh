#!/usr/bin/env bash
set -euo pipefail

HOST_NAME="com.audiostudio.airpods"
BROWSER="all"
EXTENSION_ID=""
CLI_PATH=""

usage() {
  cat <<'EOF'
Установка Native Messaging host com.audiostudio.airpods (macOS: Brave / Chrome)

Использование:
  ./install-macos.sh --extension-id <ID_РАСШИРЕНИЯ> [--browser all|brave|chrome] [--cli-path /abs/path/to/pods-control]

Пример:
  ./install-macos.sh --extension-id abcdefghijklmnopqrstuvwxyzabcdef
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --extension-id|-e)
      EXTENSION_ID="${2:-}"
      shift 2
      ;;
    --browser|-b)
      BROWSER="${2:-}"
      shift 2
      ;;
    --cli-path)
      CLI_PATH="${2:-}"
      shift 2
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      echo "Неизвестный параметр: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [[ ! "$EXTENSION_ID" =~ ^[a-p]{32}$ ]]; then
  echo "Ошибка: укажите корректный 32-символьный ID расширения (--extension-id). Его можно скопировать на странице brave://extensions или chrome://extensions." >&2
  exit 2
fi

if [[ "$BROWSER" != "all" && "$BROWSER" != "brave" && "$BROWSER" != "chrome" ]]; then
  echo "Ошибка: --browser должен быть all, brave или chrome." >&2
  exit 2
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HOST_SCRIPT="$(cd "$SCRIPT_DIR/.." && pwd)/src/host.mjs"

if [[ ! -f "$HOST_SCRIPT" ]]; then
  echo "Ошибка: не найден файл хоста: $HOST_SCRIPT" >&2
  exit 1
fi

NODE_BIN="$(command -v node || true)"
if [[ -z "$NODE_BIN" ]]; then
  for candidate in /opt/homebrew/bin/node /usr/local/bin/node; do
    if [[ -x "$candidate" ]]; then
      NODE_BIN="$candidate"
      break
    fi
  done
fi

if [[ -z "$NODE_BIN" || ! -x "$NODE_BIN" ]]; then
  echo "Ошибка: Node.js не найден. Установите Node.js >= 20." >&2
  exit 1
fi

NODE_MAJOR="$("$NODE_BIN" -p 'process.versions.node.split(".")[0]')"
if [[ "$NODE_MAJOR" -lt 20 ]]; then
  echo "Ошибка: требуется Node.js >= 20 (найден v$("$NODE_BIN" -v))." >&2
  exit 1
fi

if [[ -n "$CLI_PATH" && ( "${CLI_PATH:0:1}" != "/" || ! -x "$CLI_PATH" ) ]]; then
  echo "Ошибка: --cli-path должен быть абсолютным путём к исполняемому файлу pods-control." >&2
  exit 2
fi

SUPPORT_DIR="$HOME/Library/Application Support/$HOST_NAME"
LAUNCHER_PATH="$SUPPORT_DIR/run-host.sh"
mkdir -p "$SUPPORT_DIR"

{
  echo '#!/bin/sh'
  if [[ -n "$CLI_PATH" ]]; then
    printf 'export PULSE_AIRPODS_CLI_PATH=%q\n' "$CLI_PATH"
  fi
  printf 'exec %q %q\n' "$NODE_BIN" "$HOST_SCRIPT"
} > "$LAUNCHER_PATH"
chmod 755 "$LAUNCHER_PATH"
chmod 755 "$HOST_SCRIPT"

write_manifest() {
  local target_dir="$1"
  local label="$2"
  mkdir -p "$target_dir"
  local manifest_file="$target_dir/$HOST_NAME.json"

  "$NODE_BIN" -e '
    const fs = require("node:fs");
    const [outFile, hostName, launcher, extId] = process.argv.slice(1);
    const manifest = {
      name: hostName,
      description: "Pulse+ Native Messaging host for AirPods Pro control",
      path: launcher,
      type: "stdio",
      allowed_origins: [`chrome-extension://${extId}/`],
    };
    fs.writeFileSync(outFile, JSON.stringify(manifest, null, 2) + "\n", "utf8");
  ' "$manifest_file" "$HOST_NAME" "$LAUNCHER_PATH" "$EXTENSION_ID"

  echo "✓ Установлен манифест для $label: $manifest_file"
}

if [[ "$BROWSER" == "all" || "$BROWSER" == "brave" ]]; then
  write_manifest "$HOME/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts" "Brave"
fi

if [[ "$BROWSER" == "all" || "$BROWSER" == "chrome" ]]; then
  write_manifest "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts" "Chrome"
fi

echo "✓ Обёртка хоста: $LAUNCHER_PATH"

if [[ -z "$CLI_PATH" ]] && ! command -v pods-control >/dev/null 2>&1 && [[ ! -x /opt/homebrew/bin/pods-control ]] && [[ ! -x /usr/local/bin/pods-control ]]; then
  echo ""
  echo "⚠ Внимание: CLI pods-control сейчас не найден."
  echo "  Установите его командой: brew install raulgg/tap/pods-control"
fi

echo ""
echo "Готово. Перезапустите расширение (или откройте popup Pulse+) и проверьте блок AirPods."
