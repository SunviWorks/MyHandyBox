#!/usr/bin/env bash
# MyHandyBox - developed by Aseem Sharma
# Stops a running MyHandyBox. Usage: ./stop.sh
# "./stop.sh --check" only answers whether this copy is running (exit code 0 = yes); the start scripts use that.
DIR="$(cd "$(dirname "$0")" && pwd)"
PID_FILE="$DIR/app/myhandybox.pid"
RUN_FILE="$DIR/app/myhandybox.run"

PID=""
[ -f "$PID_FILE" ] && PID="$(tr -dc '0-9' < "$PID_FILE")"

# A process number can be reused after a crash or restart. It is ours only if it runs the program file recorded in
# myhandybox.run. Without that file (a copy started by an older version) it must be called Program.
is_ours() {
  [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null || return 1
  local want exe folder
  # the third line is the folder it was started from: files copied along with a folder must not make that program ours
  folder="$(sed -n 3p "$RUN_FILE" 2>/dev/null | tr -d '\r')"
  [ -z "$folder" ] || [ "$folder" = "$DIR" ] || [ "$folder" -ef "$DIR" ] || return 1
  want="$(sed -n 2p "$RUN_FILE" 2>/dev/null | tr -d '\r')"
  if [ -z "$want" ]; then
    case "$(ps -p "$PID" -o comm= 2>/dev/null)" in *Program*) return 0 ;; *) return 1 ;; esac
  fi
  exe="$(readlink "/proc/$PID/exe" 2>/dev/null)"                 # Linux
  [ -n "$exe" ] || exe="$(ps -p "$PID" -o comm= 2>/dev/null)"    # macOS gives the full path
  exe="${exe% (deleted)}"
  [ "$exe" = "$want" ] || [ "$exe" -ef "$want" ]
}

# Every process below the given one (running scripts), so they stop with MyHandyBox, as on Windows.
below() {
  command -v pgrep >/dev/null 2>&1 || return 0
  local child
  for child in $(pgrep -P "$1"); do below "$child"; echo "$child"; done
}

if [ "$1" = "--check" ]; then
  is_ours
  exit
fi

if [ ! -f "$PID_FILE" ]; then
  echo "MyHandyBox does not appear to be running."
elif is_ours; then
  CHILDREN="$(below "$PID")"                 # listed first: once MyHandyBox is gone they can no longer be traced to it
  if ! kill "$PID"; then echo "Could not stop process $PID."; exit 1; fi
  [ -n "$CHILDREN" ] && kill $CHILDREN 2>/dev/null
  # It takes a moment to end. Say "stopped" only once it has, so that a start right after finds the port free.
  left=50
  while kill -0 "$PID" 2>/dev/null && [ "$left" -gt 0 ]; do sleep 0.2; left=$((left - 1)); done
  if kill -0 "$PID" 2>/dev/null; then echo "MyHandyBox is still shutting down."; else echo "MyHandyBox stopped."; fi
else
  echo "MyHandyBox is not running. Nothing was stopped."
fi
rm -f "$PID_FILE" "$RUN_FILE"
