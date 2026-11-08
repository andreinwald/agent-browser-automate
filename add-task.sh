#!/usr/bin/env bash
dir="$(cd "$(dirname "$0")" && pwd)/storage/inbox"
printf '%s\n' "$*" > "$dir/$(uuidgen)"
