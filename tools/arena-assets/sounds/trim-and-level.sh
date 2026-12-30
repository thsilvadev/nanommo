#!/usr/bin/env bash
# One-off clean-up of older sounds (2026-12-30): cuts the silence before the sound and raises the quiet ones.
# The player's volume tops out at 1, so a quiet file can only be fixed in the file. Run once on the originals
# (git show 95ff03da:<file>); running it again would raise them twice.
#   tools/arena-assets/sounds/trim-and-level.sh <dir with the originals> <dir to write>
set -euo pipefail
from=$1 to=$2
make() { # file, seconds to cut from the start, dB to add
  mkdir -p "$to/$(dirname "$1")"
  ffmpeg -nostdin -v error -y -i "$from/$1" -af "atrim=start=$2,asetpts=PTS-STARTPTS,volume=$3dB,alimiter=limit=0.9:attack=2:release=60:level=false" -map_metadata -1 -codec:a libmp3lame -q:a 2 "$to/$1"
}
make poisonDamage.mp3 0.64 5
make new_packs/7/heal.mp3 0.38 0
make eat.mp3 0.09 2
make new_packs/2/boughtItemFromNpc.mp3 0 17
make new_packs/2/gather.mp3 0 7
make eGem.mp3 0 4
make new_packs/4/mailInbox.mp3 0 10
