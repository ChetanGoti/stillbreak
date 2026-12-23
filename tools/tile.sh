#!/bin/zsh
# tile.sh list.txt out.jpg cols tilewidth
D=$(mktemp -d); i=0; while read -r f; do [ -n "$f" ] && { ffmpeg -nostdin -y -v error -i $f -vf scale=$4:-2 $D/$(printf %03d $i).png; i=$((i+1)); }; done < $1
ffmpeg -nostdin -y -v error -framerate 1 -i $D/%03d.png -vf "tile=$3x$(((i+$3-1)/$3))" -frames:v 1 -q:v 3 $2; rm -r $D
