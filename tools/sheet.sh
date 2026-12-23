#!/bin/zsh
# Dev contact sheets. usage: tools/sheet.sh jobs.json sheet.jpg cols [w h] ; jobs are split over two browsers in parallel
J=$1; OUT=$2; C=${3:-2}; W=${4:-1280}; H=${5:-720}; TW=${6:-960}
node -e 'const fs=require("fs"),j=JSON.parse(fs.readFileSync(process.argv[1]));const m=Math.ceil(j.length/2);fs.writeFileSync(process.argv[1]+".1",JSON.stringify(j.slice(0,m)));fs.writeFileSync(process.argv[1]+".2",JSON.stringify(j.slice(m)));fs.writeFileSync(process.argv[1]+".l",j.map(x=>x.out).join("\n")+"\n")' $J
(node tools/shot.mjs $J.1 $W $H | grep -v 404) & (node tools/shot.mjs $J.2 $W $H | grep -v -E "404|^ready") & wait
zsh tools/tile.sh $J.l $OUT $C $TW
