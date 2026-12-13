#!/usr/bin/env bash
set -euo pipefail

if ! command -v spicetify &> /dev/null; then
    echo "Error: Spicetify not found. Install it first: https://spicetify.app/docs/getting-started"
    exit 1
fi

case "$OSTYPE" in
    darwin*|linux*) ;;
    *)
        echo "Error: Unsupported operating system"
        exit 1
        ;;
esac

url="https://raw.githubusercontent.com/NightMortal/Custom-Spicetify-Extensions/main/Copy_Context/Copy_Context.js"
default_dir="$HOME/.config/spicetify/Extensions"
extensions_dir=""

# `spicetify -c` prints the config file path.
config_file=$(spicetify -c 2>/dev/null | head -n 1 || true)
if [ -n "$config_file" ] && [ -f "$config_file" ]; then
    ext_line=$(grep -E '^[[:space:]]*extensions_path[[:space:]]*=' "$config_file" 2>/dev/null | head -n 1 || true)
    if [ -n "$ext_line" ]; then
        extensions_dir=$(printf '%s' "$ext_line" | cut -d '=' -f2- | tr -d '[:space:]')
    fi
fi

if [ -z "$extensions_dir" ]; then
    extensions_dir="$default_dir"
fi

if [ ! -d "$extensions_dir" ]; then
    mkdir -p "$extensions_dir" || { echo "Error: Failed to create extensions directory"; exit 1; }
fi

extension_file="$extensions_dir/Copy_Context.js"

if [ ! -f "$extension_file" ]; then
    if command -v curl &> /dev/null; then
        curl -fsSL -o "$extension_file" "$url" || { echo "Error: Failed to download extension"; exit 1; }
    elif command -v wget &> /dev/null; then
        wget -q -O "$extension_file" "$url" || { echo "Error: Failed to download extension"; exit 1; }
    else
        echo "Error: Neither curl nor wget found"
        exit 1
    fi

    if [ ! -s "$extension_file" ]; then
        echo "Error: Downloaded file is empty or missing"
        rm -f "$extension_file"
        exit 1
    fi
fi

if [ -n "$(spicetify config 2>/dev/null | grep 'Copy_Context.js' || true)" ]; then
    echo "Success: Copy_Context already installed and configured"
    exit 0
fi

spicetify config extensions Copy_Context.js || { echo "Error: Failed to configure spicetify"; exit 1; }
spicetify apply || { echo "Error: Failed to apply configuration"; exit 1; }
echo "Success: Copy_Context installed"
