#!/usr/bin/env bash
set -euo pipefail

HOST_NAME="com.audiostudio.airpods"
BROWSER="all"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --browser|-b)
      BROWSER="${2:-}"
      shift 2
      ;;
    --help|-h)
      echo "Использование: ./uninstall-macos.sh [--browser all|brave|chrome]"
      exit 0
      ;;
    *)
      echo "Неизвестный параметр: $1" >&2
      exit 2
      ;;
  esac
done

remove_manifest() {
  local target_file="$1/$HOST_NAME.json"
  local label="$2"
  if [[ -f "$target_file" ]]; then
    rm -f "$target_file"
    echo "✓ Удалён манифест для $label: $target_file"
  else
    echo "• Манифест для $label не найден ($target_file)"
  fi
}

if [[ "$BROWSER" == "all" || "$BROWSER" == "brave" ]]; then
  remove_manifest "$HOME/Library/Application Support/BraveSoftware/Brave-Browser/NativeMessagingHosts" "Brave"
fi

if [[ "$BROWSER" == "all" || "$BROWSER" == "chrome" ]]; then
  remove_manifest "$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts" "Chrome"
fi

SUPPORT_DIR="$HOME/Library/Application Support/$HOST_NAME"
if [[ "$BROWSER" == "all" && -d "$SUPPORT_DIR" ]]; then
  rm -rf "$SUPPORT_DIR"
  echo "✓ Удалена директория обёртки: $SUPPORT_DIR"
fi

echo "Удаление завершено."
