// 公開するファイル（index.html・css・js・img）だけを public フォルダーに写す
// 使い方：node build.mjs → netlify deploy --prod
import fs from "node:fs";

fs.rmSync("public", { recursive: true, force: true });
fs.mkdirSync("public");
for (const name of ["index.html", "css", "js", "img"]) {
  fs.cpSync(name, "public/" + name, { recursive: true });
}
console.log("public に写しました");
