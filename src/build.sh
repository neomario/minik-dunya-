#!/bin/sh
# Minik Dünya — derleme: src/ klasöründe çalıştır → ../index.html üretir
set -e
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
npx esbuild app.jsx --bundle --minify --format=iife --jsx=automatic --target=safari15 --define:process.env.NODE_ENV='"production"' --outfile=bundle.js --log-level=warning
npx tailwindcss -i tw.css -o tw.out.css --minify 2>/dev/null
python3 - <<'P'
s=open('shell.html').read(); b=open('bundle.js').read(); tw=open('tw.out.css').read(); fo=open('fonts.css').read()
open('../index.html','w').write(s.replace('/*FONTS*/',fo).replace('/*TW*/',tw).replace('/*BUNDLE*/',b.replace('</','<\\/')))
print('index.html hazır')
P
