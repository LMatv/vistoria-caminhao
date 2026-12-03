// Monta a pasta artefato/ (versão para salvar como artefato do Claude):
// jsPDF e fontes vêm de CDNs permitidos; sem service worker nem manifesto.
const fs = require("fs"), path = require("path");
const R = path.join(__dirname, ".."), A = path.join(R, "app"), D = path.join(R, "artefato");
fs.rmSync(D, { recursive: true, force: true });
for (const f of ["js/app.js", "js/banco.js", "js/dados.js", "js/desenhos.js", "js/fotos.js", "js/relatorio.js", "icons/icone-192.png"]) {
  fs.mkdirSync(path.dirname(path.join(D, f)), { recursive: true });
  fs.copyFileSync(path.join(A, f), path.join(D, f));
}
let css = fs.readFileSync(path.join(A, "css/app.css"), "utf8").replace(/^@font-face.*\n/gm, "");
fs.mkdirSync(path.join(D, "css")); fs.writeFileSync(path.join(D, "css/app.css"), css);
let html = fs.readFileSync(path.join(A, "index.html"), "utf8")
  .replace(/<link rel="manifest"[^>]*>\n/, "")
  .replace('<link rel="stylesheet" href="css/app.css">',
    '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;600&family=Barlow+Condensed:wght@600;700&display=swap">\n<link rel="stylesheet" href="css/app.css">')
  .replace('<script src="vendor/jspdf.umd.min.js"></script>', '<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>');
if (!html.includes("cdnjs") || html.includes("vendor/")) throw new Error("troca no index.html falhou");
fs.writeFileSync(path.join(D, "index.html"), html);
console.log("artefato/ pronto");
