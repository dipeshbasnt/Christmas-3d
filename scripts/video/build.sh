#!/bin/bash
# Marketing video: one 15 s edit in two shapes (9:16 and 16:9). No words burned in; captions are the .srt files.
# Needs: the dev server on :8080 (node scripts/dev.mjs), a GPU, ffmpeg, Playwright. Usage: scripts/video/build.sh [--no-record]
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$HERE/../.."; OUT="$ROOT/docs/marketing/video"
WORK="${WORK:-$HOME/.cache/rato-video}"; mkdir -p "$WORK/seg"; cd "$WORK"
export GROOT="$(npm root -g)" FRAMES="$WORK/frames" OV="$WORK/ov"
if [ "$1" != "--no-record" ]; then for s in chatP guestP guestW makerP makerW; do node "$HERE/recv.cjs" $s; done; fi
node "$HERE/overlays.cjs"
MUSIC="$ROOT/public/assets/audio/jingle-bells.mp3"; ENC="-c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -r 30"
# seg <out> <scene> <start s> <dur s> <W> <H> <overlay or ->
seg() { local n=$(printf %.0f "$(echo "$3*30" | bc)") f=$(printf %.0f "$(echo "$4*30" | bc)"); local src="-framerate 30 -start_number $n -i frames/$2/%05d.jpg"
  if [ "$7" = "-" ]; then ffmpeg -v error -y $src -frames:v $f -vf "scale=$5:$6,setsar=1" $ENC seg/$1.mp4
  else ffmpeg -v error -y $src -i ov/$7.png -frames:v $f -filter_complex "[0]scale=$5:$6,setsar=1[v];[v][1]overlay=0:0" $ENC seg/$1.mp4; fi; }
end() { ffmpeg -v error -y -loop 1 -framerate 30 -i ov/$3.png -t $2 -vf "fade=in:0:8,setsar=1" $ENC seg/$1.mp4; }
# The card's reveal chime: three bell notes
ffmpeg -v error -y -f lavfi -i "aevalsrc='0.35*sin(2*PI*1047*t)*exp(-4*t)':d=1.6" -f lavfi -i "aevalsrc='0.35*sin(2*PI*1319*t)*exp(-4*t)':d=1.6" \
  -f lavfi -i "aevalsrc='0.35*sin(2*PI*1568*t)*exp(-3*t)':d=2" -filter_complex "[1]adelay=140[b];[2]adelay=280[c];[0][b][c]amix=3:normalize=0" chime.wav
mux() { printf "file 'seg/$1%s.mp4'\n" 1 2 3 4 5 6 > $1.txt; ffmpeg -v error -y -f concat -safe 0 -i $1.txt -c copy $1.mp4
  ffmpeg -v error -y -i $1.mp4 -i "$MUSIC" -i chime.wav -filter_complex \
  "[1]atrim=0:15,volume=0.55,afade=t=out:st=13.5:d=1.5[m];[2]adelay=3000|3000,volume=0.9[c];[m][c]amix=2:normalize=0[a]" \
  -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k -movflags +faststart "$OUT/$2"; }
# Upright 9:16
seg p1 chatP 0.3 1.0 1080 1920 logoP; seg p2 guestP 0.5 2.0 1080 1920 logoP; seg p3 guestP 2.5 2.5 1080 1920 logoP
seg p4 guestP 5.5 3.5 1080 1920 -; seg p5 makerP 0.3 3.0 1080 1920 -; end p6 3.0 endP
mux p rato-panda-christmas-reels.mp4
# Wide 16:9 (the phone chat sits in the middle over a blurred copy of itself)
ffmpeg -v error -y -framerate 30 -start_number 9 -i frames/chatP/%05d.jpg -i ov/logoW.png -frames:v 30 -filter_complex \
  "[0]split[a][b];[a]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,boxblur=24:2,eq=brightness=-0.25[bg];[b]scale=-2:1080[fg];[bg][fg]overlay=(W-w)/2:0,setsar=1[v];[v][1]overlay=0:0" $ENC seg/w1.mp4
seg w2 guestW 0.5 2.0 1920 1080 logoW; seg w3 guestW 2.5 2.5 1920 1080 logoW
seg w4 guestW 5.5 3.5 1920 1080 -; seg w5 makerW 0.3 3.0 1920 1080 -; end w6 3.0 endW
mux w rato-panda-christmas-wide.mp4
ls -la "$OUT"
