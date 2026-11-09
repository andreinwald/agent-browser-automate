#!/usr/bin/env bash
dir="$(cd "$(dirname "$0")" && pwd)/storage"
mkdir -p "$dir"
touch "$dir/kill"
