/* Banco no próprio celular (IndexedDB).
   - "vistorias": uma linha por vistoria (rascunho ou finalizada)
   - "fotos": as fotos de cada item, guardadas como arquivo (Blob)
   - "rotas": rotas montadas pelo gerente neste aparelho (sobem ao servidor quando ele for ligado) */
const Banco = (() => {
  const NOME = "vistoria-caminhao", VERSAO = 2;
  let conexao;

  function abrir() {
    if (conexao) return conexao;
    conexao = new Promise((ok, erro) => {
      const req = indexedDB.open(NOME, VERSAO);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("vistorias")) {
          const v = db.createObjectStore("vistorias", { keyPath: "id" });
          v.createIndex("status", "status");
        }
        if (!db.objectStoreNames.contains("fotos")) {
          const f = db.createObjectStore("fotos", { keyPath: "id" });
          f.createIndex("vistoriaId", "vistoriaId");
        }
        if (!db.objectStoreNames.contains("rotas")) {
          const r = db.createObjectStore("rotas", { keyPath: "id" });
          r.createIndex("data", "data");
        }
      };
      req.onsuccess = () => ok(req.result);
      req.onerror = () => erro(req.error);
    });
    return conexao;
  }

  async function tx(lojas, modo, fn) {
    const db = await abrir();
    return new Promise((ok, erro) => {
      const t = db.transaction(lojas, modo);
      let resultado;
      Promise.resolve(fn(t)).then(r => { resultado = r; });
      t.oncomplete = () => ok(resultado);
      t.onerror = () => erro(t.error);
      t.onabort = () => erro(t.error);
    });
  }
  const pedido = req => new Promise((ok, erro) => { req.onsuccess = () => ok(req.result); req.onerror = () => erro(req.error); });

  return {
    salvarVistoria: v => tx("vistorias", "readwrite", t => pedido(t.objectStore("vistorias").put(v))),
    vistoria: id => tx("vistorias", "readonly", t => pedido(t.objectStore("vistorias").get(id))),
    async vistorias() {
      const todas = await tx("vistorias", "readonly", t => pedido(t.objectStore("vistorias").getAll()));
      return todas.sort((a, b) => (b.fim || b.inicio) - (a.fim || a.inicio));
    },
    async rascunho() {
      const r = await tx("vistorias", "readonly", t => pedido(t.objectStore("vistorias").index("status").getAll("rascunho")));
      return r.sort((a, b) => b.inicio - a.inicio)[0] || null;
    },
    salvarFoto: f => tx("fotos", "readwrite", t => pedido(t.objectStore("fotos").put(f))),
    foto: id => tx("fotos", "readonly", t => pedido(t.objectStore("fotos").get(id))),
    apagarFoto: id => tx("fotos", "readwrite", t => pedido(t.objectStore("fotos").delete(id))),
    salvarRota: r => tx("rotas", "readwrite", t => pedido(t.objectStore("rotas").put(r))),
    rota: id => tx("rotas", "readonly", t => pedido(t.objectStore("rotas").get(id))),
    rotasDoDia: data => tx("rotas", "readonly", t => pedido(t.objectStore("rotas").index("data").getAll(data))),
    apagarRota: id => tx("rotas", "readwrite", t => pedido(t.objectStore("rotas").delete(id))),
    apagarVistoria: id => tx(["vistorias", "fotos"], "readwrite", async t => {
      t.objectStore("vistorias").delete(id);
      const fotos = t.objectStore("fotos");
      const chaves = await pedido(fotos.index("vistoriaId").getAllKeys(id));
      chaves.forEach(k => fotos.delete(k));
    }),
  };
})();
