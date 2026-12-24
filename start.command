#!/usr/bin/env bash
# MyHandyBox - developed by Aseem Sharma
# macOS: double-click this file. Starts MyHandyBox; it hands over to start.sh (a Mac does not run .sh files on double-click).
exec bash "$(dirname "$0")/start.sh" "$@"
