#!/usr/bin/env bash
# MyHandyBox - developed by Aseem Sharma
# Starts MyHandyBox. Usage: ./start.sh   (first time: chmod +x *.sh)   If it is already running, its page is opened instead.
cd "$(dirname "$0")/app" || exit 1
export MYHANDYBOX_LAUNCHER=1
# The .NET tool that runs MyHandyBox reports nothing about its use to Microsoft and does not look for updates.
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE=1

open_page() {
  [ "$MYHANDYBOX_NO_BROWSER" = "1" ] && return
  if command -v xdg-open >/dev/null 2>&1; then xdg-open "$1" >/dev/null 2>&1
  elif command -v open >/dev/null 2>&1; then open "$1"
  fi
}

if bash ../stop.sh --check; then
  URL="$(sed -n 1p myhandybox.run 2>/dev/null | tr -d '\r')"
  echo "MyHandyBox is already running."
  # On a Mac the desktop shortcut asks the running program to show the page: it opens the app installed from MyHandyBox's
  # address when there is one (which brings its window forward). Should it not manage, the address is opened as below.
  if [ "$MYHANDYBOX_WINDOW" = "1" ] && [ "$MYHANDYBOX_NO_BROWSER" != "1" ] && [ "$(uname -s)" = "Darwin" ]; then
    EXE="$(sed -n 2p myhandybox.run 2>/dev/null | tr -d '\r')"
    case "$URL" in http://*) [ -x "$EXE" ] && "$EXE" --window "$URL" && exit 0 ;; esac
  fi
  # the desktop shortcut: the page is told so (Home then follows the "quick start" setting)
  case "$MYHANDYBOX_WINDOW,$URL" in 1,http://*) URL="${URL%/}/?quick=1" ;; esac
  case "$URL" in
    http://*) echo "$URL"; open_page "$URL" ;;
    *) echo "Use the MyHandyBox page that is already open, or run ./stop.sh first." ;;
  esac
  exit 0
fi

# Fast start (fast-start.txt beside this file): the program is built once into fast-start/ and that copy is run from then on.
ROOT="$(cd .. && pwd)"
BUILT="$ROOT/fast-start/Program"
# Ask the built program. 0 = fine, 10 = built from other source, anything else = it did not run.
ask_built() {
  "$BUILT" --fast-start "$1" >/dev/null 2>&1
  local code=$? where
  case $code in 0|10) return $code ;; esac
  # perhaps .NET is somewhere unusual, where only the "dotnet" command finds it: say where it is and ask again
  where="$(dotnet --list-runtimes 2>/dev/null | sed -n 's|^Microsoft\.NETCore\.App 10\..*\[\(.*\)/shared/Microsoft\.NETCore\.App\]$|\1|p' | tail -n 1)"
  [ -n "$where" ] || return $code
  export DOTNET_ROOT="$where"
  "$BUILT" --fast-start "$1" >/dev/null 2>&1
}

FAST=""
TRY_FAST=""
[ -f "$ROOT/fast-start.txt" ] && [ ! -f "$ROOT/fast-start/cannot-run.txt" ] && TRY_FAST=1
[ -n "$TRY_FAST" ] && [ -f "$BUILT" ] && ask_built check && FAST="$BUILT"

# A copy that is current needs no SDK check and no build.
if [ -z "$FAST" ]; then
  # "dotnet --version" run here follows global.json, so it fails exactly when the app could not be built.
  if ! command -v dotnet >/dev/null 2>&1 || ! dotnet --version >/dev/null 2>&1; then
    echo "MyHandyBox needs the .NET 10 SDK, and this computer does not have it."
    echo "SDKs found:"
    if command -v dotnet >/dev/null 2>&1; then dotnet --list-sdks; else echo "  none"; fi
    # A page with the direct download for this computer and what to do next (app/help).
    case "$(uname -s),$(uname -m)" in
      Darwin,arm64) PAGE=dotnet-mac.html ;;
      Darwin,*) PAGE=dotnet-mac-intel.html ;;
      MINGW*|MSYS*) PAGE=dotnet-windows.html ;;
      *) PAGE=dotnet-linux.html ;;
    esac
    HELP="$(pwd)/help/$PAGE"
    echo "How to install it: $HELP"
    [ "$MYHANDYBOX_HIDDEN" = "1" ] || open_page "$HELP"
    echo "After installing, run ./start-hidden.sh again."
    exit 1
  fi

  if [ -n "$TRY_FAST" ]; then
    echo "Preparing MyHandyBox so that it starts faster. This happens once after an install or an update."
    rm -rf "${ROOT:?}/fast-start"
    if dotnet build Program.cs --no-incremental -o "$ROOT/fast-start" -v:q -nologo; then
      if ask_built stamp; then FAST="$BUILT"
      else echo "The built program could not run on this computer. Delete this folder to try again." > "$ROOT/fast-start/cannot-run.txt"
      fi
    fi
  fi
fi

echo "Starting MyHandyBox... the first start can take a little while."
# One block, so it is read whole: an update may replace this file while MyHandyBox runs.
# Exit code 42 = restart and keep the open page, 43 = restart and open the new address.
{
  if [ -n "$FAST" ]; then "$FAST"; else dotnet run --no-cache Program.cs; fi
  CODE=$?
  case $CODE in
    42) export MYHANDYBOX_RESTARTED=1; exec bash ../start.sh ;;
    43) unset MYHANDYBOX_RESTARTED; exec bash ../start.sh ;;
  esac
  exit $CODE
}
