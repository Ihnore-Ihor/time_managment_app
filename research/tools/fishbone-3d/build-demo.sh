#!/bin/sh
# Збирає demo.jsx в один HTML-файл без зовнішніх запитів. Запуск: sh build-demo.sh <куди.html>
# Потрібні: npm i three@0.188.0 @react-three/fiber@9.8.2 react@19.3.1 react-dom@19.3.1 esbuild
set -e
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
npx esbuild "$here/demo.jsx" --bundle --minify --jsx=automatic --format=iife --define:process.env.NODE_ENV=\"production\" --outfile="$tmp/demo.js" --log-level=error
node -e '
const fs = require("fs"), js = fs.readFileSync(process.argv[1], "utf8").replace(/<\/script/g, "<\\/script")
fs.writeFileSync(process.argv[2], `<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Проба кістки</title><style>
html,body{margin:0;height:100%;background:#17303a;color:#e6dcc3;font:17px/1.45 system-ui,sans-serif}
#app,main{min-height:100dvh}main{display:grid;grid-template-rows:1fr auto auto auto;justify-items:center;gap:12px;padding:max(16px,env(safe-area-inset-top)) 16px max(20px,env(safe-area-inset-bottom));box-sizing:border-box}
#stage{width:100%;height:100%;min-height:260px;touch-action:none;cursor:grab;display:grid;align-items:center}#stage>*{min-width:0}.flat{width:100%;max-width:1100px;margin:auto}p{margin:0}
.row{display:flex;flex-wrap:wrap;gap:12px;justify-content:center}button{font:inherit;min-height:48px;padding:0 20px;border:0;background:#e6dcc3;color:#0e1a1f;clip-path:polygon(6px 0,100% 0,calc(100% - 4px) 100%,0 100%)}button+button{background:#2c5058;color:#e6dcc3}
button:focus-visible{outline:3px solid #e8a33d;outline-offset:-5px}.note{color:#a9bba5;font-size:15px;text-align:center}</style><div id="app"></div><script>${js}</script></html>`)
' "$tmp/demo.js" "$1"
rm -r "$tmp"
