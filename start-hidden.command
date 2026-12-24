#!/usr/bin/env bash
# MyHandyBox - developed by Aseem Sharma
# macOS: double-click this file. Starts MyHandyBox in the background; it hands over to start-hidden.sh (a Mac does not run .sh files on double-click).
exec bash "$(dirname "$0")/start-hidden.sh" "$@"
