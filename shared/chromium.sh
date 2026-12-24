#!/usr/bin/env bash
# chromium.sh ARGS...: $CHROMIUM (default chromium), headless and drawing in software. Every test starts its browser here.
# --disable-gpu alone is not enough: Linux Mint's chromium script puts flags in front that turn the graphics chip back on, and a few test browsers at
# once then hung the chip and froze the desktop. Of a flag given twice the last one counts, so these come after ARGS. Diffagram's build.py and check.sh repeat them.
unset DISPLAY WAYLAND_DISPLAY
exec "${CHROMIUM:-chromium}" "$@" --headless --disable-gpu --use-gl=angle --use-angle=swiftshader --disable-gpu-rasterization --disable-accelerated-video-decode
