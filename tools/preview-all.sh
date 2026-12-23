#!/bin/zsh
# preview-all.sh outDir film:every ... : previews run side by side, then each gets a contact sheet and a loudness reading
O=$1; shift; mkdir -p $O; for a in $@; do f=${a%%:*}; e=${a##*:}; ( node tools/preview.mjs $f $O $e > $O/$f.log 2>&1; [ -s $O/$f.txt ] && zsh tools/tile.sh $O/$f.txt $O/$f.jpg ${COLS_N:-6} ${TW:-320}; [ -s $O/$f.wav ] && ffmpeg -nostdin -hide_banner -nostats -i $O/$f.wav -af ebur128=peak=true:framelog=quiet -f null - 2>&1 | grep -E "I:|LRA:|Peak:" | tr -s ' \n' ' ' >> $O/$f.log ) & done; wait
