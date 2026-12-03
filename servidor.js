// Servidor local simples (sem instalar nada): node servidor.js  →  http://localhost:8080
const http = require("http"), fs = require("fs"), path = require("path"), os = require("os");
const RAIZ = path.join(__dirname, "app"), PORTA = Number(process.env.PORT) || 8080;
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json", ".svg": "image/svg+xml" };
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (p.endsWith("/")) p += "index.html";
  const arq = path.normalize(path.join(RAIZ, p));
  if (!arq.startsWith(RAIZ)) { res.writeHead(403); return res.end(); }
  fs.readFile(arq, (err, dados) => {
    if (err) { res.writeHead(404); return res.end("Não encontrado"); }
    res.writeHead(200, { "Content-Type": TIPOS[path.extname(arq)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(dados);
  });
}).listen(PORTA, "0.0.0.0", () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === "IPv4" && !i.internal).map(i => i.address);
  console.log(`Vistoria rodando:\n  neste PC:   http://localhost:${PORTA}`);
  ips.forEach(ip => console.log(`  no celular: http://${ip}:${PORTA}  (mesmo Wi-Fi)`));
});
