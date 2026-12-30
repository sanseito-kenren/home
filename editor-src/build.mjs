// npm run build で ../assets/ に配信用の1ファイルずつを出力する
import { build } from "esbuild";
await build({
    entryPoints: { "highlight-sanitize": "src/sanitize.js", "highlight-editor": "src/editor.js" },
    outdir: "../assets",
    bundle: true,
    minify: true,
    format: "iife",
    target: "es2020",
    legalComments: "eof",
});
