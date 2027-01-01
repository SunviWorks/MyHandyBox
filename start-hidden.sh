#!/usr/bin/env bash
# MyHandyBox - developed by Aseem Sharma
# Starts MyHandyBox in the background with no terminal attached. If it is already running, its page is opened instead.
# Messages go to ${TMPDIR:-/tmp}/myhandybox.log. To quit: Quit button in the page, or ./stop.sh
cd "$(dirname "$0")/app" || exit 1
LOG="${TMPDIR:-/tmp}/myhandybox.log"
# The .NET tool that runs MyHandyBox reports nothing about its use to Microsoft and does not look for updates.
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE=1

# Already running, or no usable SDK: start.sh says so (and opens the page), so the rules are written once.
if bash ../stop.sh --check || ! command -v dotnet >/dev/null 2>&1 || ! dotnet --version >/dev/null 2>&1; then
  exec bash ../start.sh
fi

# start.sh does the running (and runs MyHandyBox again after Restart). Wait until it is up, so a failure is not silent.
# The log is emptied here first. The line that starts start.sh empties it too, but perhaps only after we have looked, and an
# earlier run's "is running at" would then pass for this start.
# /tmp is shared on Linux: a log left there by somebody else cannot be written, so this person gets one of their own.
{ : > "$LOG"; } 2>/dev/null || LOG="${TMPDIR:-/tmp}/myhandybox-$(id -u).log"
if ! : > "$LOG"; then
  echo "MyHandyBox could not start: its log cannot be written: $LOG"
  exit 1
fi
nohup bash ../start.sh < /dev/null > "$LOG" 2>&1 &
CHILD=$!
while kill -0 "$CHILD" 2>/dev/null && ! grep -q "MyHandyBox is running at" "$LOG"; do
  sleep 1
done
if grep -q "MyHandyBox is running at" "$LOG"; then
  echo "MyHandyBox is running in the background. Log: $LOG"
  exit 0
fi
echo "MyHandyBox could not start. Details are in $LOG"
tail -n 15 "$LOG"
exit 1
