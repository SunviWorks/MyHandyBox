#!/usr/bin/env bash
# MyHandyBox - developed by Aseem Sharma
# macOS: double-click this file. Stops MyHandyBox; it hands over to stop.sh (a Mac does not run .sh files on double-click).
exec bash "$(dirname "$0")/stop.sh" "$@"
