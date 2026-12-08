/* Funciona sem internet: guarda os arquivos do app no celular.
   Sempre tenta a versão nova primeiro; se não tiver sinal, usa a guardada. */
const CACHE = "vistoria-v10";
const ARQUIVOS = [
  "./", "index.html", "css/app.css", "manifest.webmanifest",
  "js/config.js", "js/dados.js", "js/desenhos.js", "js/banco.js", "js/fotos.js", "js/relatorio.js",
  "js/nuvem.js", "js/gestor.js", "js/tempos.js", "js/otimizar.js", "js/rotas.js", "js/app.js",
  "vendor/jspdf.umd.min.js", "vendor/supabase.js",
  "fonts/barlow-latin-400-normal.woff2", "fonts/barlow-latin-600-normal.woff2",
  "fonts/barlow-condensed-latin-600-normal.woff2", "fonts/barlow-condensed-latin-700-normal.woff2",
  "icons/icone-192.png", "icons/icone-512.png", "icons/icone-maskable-512.png",
];
// cache "reload": ao instalar, pega os arquivos do servidor, não da memória do navegador.
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQUIVOS.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match("index.html")))
  );
});
