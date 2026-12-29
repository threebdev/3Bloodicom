#!/bin/sh
# Everything from the Blood source: the two WebAssembly modules, then the package in js/dist. Needs Blood 0.0.25.
set -e; cd "$(dirname "$0")"
web="--target wasm32-unknown-unknown --emit cdylib"
blood build wasm $web --opt s -o js/engine.wasm
blood build glass $web --opt z -o js/glass.wasm
blood build tools -o build-tools
./build-tools pack js js/engine.wasm js/glass.wasm
