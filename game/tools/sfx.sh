#!/bin/sh
# Cuts the recorded effects used by the Playgama build out of the CC0 "game-sound-effects" npm package.
#   sh tools/sfx.sh <package>/public/sounds playgama/audio
set -eu
S=$1; O=$2
cut() { # name, source, start, length, peak dB
  ffmpeg -y -v error -ss "$3" -t "$4" -i "$S/$2.mp3" -af "loudnorm=I=-18:TP=$5,afade=t=out:st=$(awk "BEGIN{print $4*0.7}"):d=$(awk "BEGIN{print $4*0.3}")" -ac 1 -ar 44100 -c:a libmp3lame -b:a 64k "$O/$1.mp3"
}
cut pop     interface-sounds/pluck_001            0 0.13 -4
cut coin    rpg-audio/handleCoins2                0 0.36 -6
cut tick    casino-audio/chip-lay-1               0 0.15 -8
cut place   impact-sounds/impactWood_light_000    0 0.25 -4
cut machine rpg-audio/metalLatch                  0 0.28 -6
cut trash   rpg-audio/dropLeather                 0 0.44 -4
cut horn    opengameart/car_horn-1                0 0.49 -8
cut hungry  opengameart/cow-1                     0 1.3  -6
cut feed    opengameart/eat-1                     0 0.6  -6
cut step    impact-sounds/footstep_grass_000      0 0.3  -9
cut click   interface-sounds/click_001            0 0.13 -8
cut craft   interface-sounds/confirmation_001     0 0.33 -8
cut sizzle  freesound/frying_sizzle-1             1 1.0  -9
cut bubble  opengameart/bubbles-1                 0.3 0.8 -8
cut chop    opengameart/chop_food-1               0 0.23 -6
cut whir    rpg-audio/creak1                      0 0.6  -9
cut card    rpg-audio/bookFlip2                   0 0.44 -6
cut scare   opengameart/clap-1                    0 0.13 -4
cut caw     opengameart/crow-1                    0 0.57 -6
cut bark    opengameart/dog-1                     0 0.31 -6
cut rain    opengameart/rain-1                    2 3.0  -9
