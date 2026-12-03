// Junta o app web (pasta app/) num único HTML e grava em celular/pagina.js,
// para o app Expo abrir dentro do celular SEM precisar de internet.
const fs = require("fs"), path = require("path");
const R = path.join(__dirname, ".."), A = path.join(R, "app");
const ler = f => fs.readFileSync(path.join(A, f), "utf8");
const b64 = f => fs.readFileSync(path.join(A, f)).toString("base64");

let css = ler("css/app.css").replace(/url\(\.\.\/fonts\/([^)]+)\)/g, (_, f) => `url(data:font/woff2;base64,${b64("fonts/" + f)})`);
let html = ler("index.html")
  .replace(/<link rel="manifest"[^>]*>\n/, "")
  .replace(/<link rel="(icon|apple-touch-icon)"[^>]*>\n/g, "")
  .replace('<link rel="stylesheet" href="css/app.css">', () => `<style>\n${css}\n</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, src) => `<script>\n${ler(src).replace(/<\/script/gi, "<\/script")}\n</script>`);
if (/src="(js|vendor)\//.test(html) || html.includes('href="css/')) throw new Error("sobrou arquivo externo no HTML");
fs.writeFileSync(path.join(R, "celular", "pagina.js"), "// Gerado por scripts/montar-celular.js — não editar à mão.\nexport default " + JSON.stringify(html) + ";\n");
console.log("celular/pagina.js pronto:", Math.round(html.length / 1024), "KB");
