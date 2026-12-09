#!/usr/bin/env bash
# Build the App Store app preview (iPhone, 886x1920, 30fps, H.264, silent AAC)
# from iOS Simulator recordings of the real app (iPhone 17 Pro Max, 1320x2868).
#
#   store-assets/raw/preview/task.mov  : list screen. Write a task, then smash tasks (real completions)
#   store-assets/raw/preview/rare.mov  : Effect Gallery, Rare effects, one tap each
#   store-assets/raw/preview/epic.mov  : Effect Gallery, Epic effects, one tap each
#   (xcrun simctl io <udid> recordVideo --codec=h264 <file>)
#
# Each scene is cut out of a long recording by time range (the gaps between taps are
# tool latency, not content), padded a little, and joined in the order below.
# Spec: 15-30 s, <=30 fps, 886x1920, stereo AAC. Keep the total under 30 s.
#
# Usage: bash scripts/store-preview/build.sh [ja|en]     (default: ja)
#   ja : raw/preview/{task,rare,epic}.mov      -> ios/preview/pixdone-effects-886x1920.mp4
#   en : raw/preview/en/{task,rare,epic}.mov   -> ios/preview/pixdone-effects-886x1920-en.mp4
#        (app language set to English; English task names)
set -euo pipefail
cd "$(dirname "$0")/../.."
LANG_CODE="${1:-ja}"
if [ "$LANG_CODE" = en ]; then
  RAW=store-assets/raw/preview/en
  OUT=store-assets/ios/preview/pixdone-effects-886x1920-en.mp4
else
  RAW=store-assets/raw/preview
  OUT=store-assets/ios/preview/pixdone-effects-886x1920.mp4
fi
PRE=0.35   # seconds kept before the effect starts (gallery clips)
POST=0.5   # seconds kept after it ends (gallery clips)
mkdir -p "$(dirname "$OUT")"

# file start end pad   ("pad" = apply PRE/POST, "raw" = use the range as is)
if [ "$LANG_CODE" = en ]; then
SEGS=(
  "task 2.10 3.60 raw"     # tap + : sheet opens
  "task 6.20 9.00 raw"     # type, send, task appears in the list
  "task 10.70 13.00 raw"   # Fighter / Punch
  "task 15.00 17.70 raw"   # Chomp
  "task 23.40 27.70 raw"   # Bomb
  "rare 2.38 3.40 pad"     # Glitch Slide
  "rare 6.455 7.54 pad"    # Neon Warp
  "epic 2.31 3.39 pad"     # Freeze
  "epic 7.26 8.34 pad"     # Giant Tree Grow
  "epic 11.98 13.76 pad"   # Owl Blink
  "epic 16.74 18.58 pad"   # Neon Big Bang
)
else
SEGS=(
  # --- 1. Write a task (real list screen) ---
  "task 12.40 13.60 raw"   # tap + : sheet opens
  "task 15.40 18.90 raw"   # type, send, task appears in the list
  # --- 2. Smash real tasks ---
  "task 20.20 23.60 raw"   # Bomb
  "task 24.70 27.30 raw"   # Chomp
  "task 29.10 31.80 raw"   # Rainbow Smash
  # --- 3. More effects (Effect Gallery) ---
  "rare 4.74 5.82 pad"     # Glitch Slide
  "rare 7.87 8.94 pad"     # Neon Warp
  "epic 3.84 5.09 pad"     # Freeze
  "rare 23.57 24.67 pad"   # Laser Cutter
  "epic 21.66 22.74 pad"   # Giant Tree Grow
  "epic 26.39 28.17 pad"   # Owl Blink
  "epic 30.70 32.74 pad"   # Neon Big Bang
)
fi

inputs=(-i "$RAW/task.mov" -i "$RAW/rare.mov" -i "$RAW/epic.mov")
filter=""; labels=""; n=0
for seg in "${SEGS[@]}"; do
  seg="${seg%%#*}"
  read -r f s e mode <<<"$seg"
  case "$f" in task) idx=0;; rare) idx=1;; epic) idx=2;; esac
  if [ "$mode" = pad ]; then
    ss=$(awk -v s="$s" -v p="$PRE" 'BEGIN{v=s-p; if(v<0)v=0; printf "%.3f", v}')
    ee=$(awk -v e="$e" -v p="$POST" 'BEGIN{printf "%.3f", e+p}')
  else ss=$s; ee=$e; fi
  filter+="[$idx:v]fps=30,trim=start=$ss:end=$ee,setpts=PTS-STARTPTS,scale=886:1925:flags=lanczos,crop=886:1920:0:2,setsar=1[v$n];"
  labels+="[v$n]"; n=$((n+1))
done
filter+="${labels}concat=n=$n:v=1:a=0,format=yuv420p[v]"

ffmpeg -hide_banner -y "${inputs[@]}" \
  -f lavfi -i "anullsrc=channel_layout=stereo:sample_rate=48000" \
  -filter_complex "$filter" -map "[v]" -map "3:a" \
  -c:v libx264 -profile:v high -level 4.0 -b:v 11M -maxrate 12M -bufsize 24M -r 30 \
  -c:a aac -b:a 256k -ar 48000 -ac 2 -shortest -movflags +faststart "$OUT"
ffprobe -v error -show_entries stream=codec_name,width,height,r_frame_rate,duration -of default=nw=1 "$OUT"
