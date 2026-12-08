// Um "Supabase de mentira" em memória para os testes do navegador (Playwright intercepta as chamadas).
// Imita só o que o app usa: login anônimo, login com e-mail, as funções (rpc) e as tabelas motoristas/caminhoes,
// com as mesmas regras de acesso da migration (gestor tudo; motorista vinculado lê caminhões).
const crypto = require("node:crypto");
const chaveNome = n => String(n).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");

class SupabaseFalso {
  constructor(url) {
    this.url = url;
    this.usuarios = new Map(); // id -> {id, email, senha, anonimo}
    this.perfis = new Map();   // user_id -> {papel, motorista_id}
    this.motoristas = []; this.caminhoes = [];
    this.senhaMaster = null;
  }
  criarGestor(email, senha) {
    const id = crypto.randomUUID();
    this.usuarios.set(id, { id, email, senha, anonimo: false });
    this.perfis.set(id, { papel: "gestor" });
  }
  sessao(u) {
    const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
    const user = { id: u.id, aud: "authenticated", role: "authenticated", email: u.email || "", is_anonymous: u.anonimo, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
    return { access_token: `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: u.id, exp, role: "authenticated", aud: "authenticated" })}.x`, token_type: "bearer", expires_in: 3600 * 24, expires_at: exp, refresh_token: "r-" + u.id, user };
  }
  quem(req) {
    const t = (req.headers()["authorization"] || "").replace("Bearer ", "");
    try { return JSON.parse(Buffer.from(t.split(".")[1], "base64url")).sub; } catch { return null; }
  }
  gestor(uid) { return this.perfis.get(uid)?.papel === "gestor"; }
  meuMotorista(uid) {
    const p = this.perfis.get(uid);
    return p?.papel === "motorista" && this.motoristas.find(m => m.id === p.motorista_id && m.ativo) ? p.motorista_id : null;
  }

  async atender(route) {
    const req = route.request(), u = new URL(req.url()), metodo = req.method();
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*", "Access-Control-Expose-Headers": "*" };
    const json = (status, corpo) => route.fulfill({ status, headers: { ...cors, "Content-Type": "application/json" }, body: corpo === undefined ? "" : JSON.stringify(corpo) });
    if (metodo === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const corpo = req.postData() ? JSON.parse(req.postData()) : {};
    const uid = this.quem(req);
    const erro = msg => json(400, { code: "P0001", message: msg, details: null, hint: null });
    const p = u.pathname;

    // ---------- Auth ----------
    if (p === "/auth/v1/signup") {
      const id = crypto.randomUUID(); const usr = { id, anonimo: true };
      this.usuarios.set(id, usr); return json(200, this.sessao(usr));
    }
    if (p === "/auth/v1/token") {
      const g = u.searchParams.get("grant_type");
      if (g === "password") {
        const usr = [...this.usuarios.values()].find(x => x.email === corpo.email && x.senha === corpo.password);
        if (!usr) return json(400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
        return json(200, this.sessao(usr));
      }
      const usr = this.usuarios.get(String(corpo.refresh_token).slice(2));
      return usr ? json(200, this.sessao(usr)) : json(400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
    }
    if (p === "/auth/v1/logout") return route.fulfill({ status: 204, headers: cors });
    if (p === "/auth/v1/user") { const usr = this.usuarios.get(uid); return usr ? json(200, this.sessao(usr).user) : json(401, { msg: "invalid" }); }

    // ---------- Funções (rpc) ----------
    if (p.startsWith("/rest/v1/rpc/")) {
      if (!uid) return erro("sem_sessao");
      const f = p.slice("/rest/v1/rpc/".length);
      const perfil = this.perfis.get(uid);
      switch (f) {
        case "sou": {
          const m = this.motoristas.find(x => x.id === perfil?.motorista_id);
          return json(200, perfil ? { papel: perfil.papel, motorista_id: perfil.motorista_id || null, nome: m?.nome || null } : { papel: null });
        }
        case "listar_motoristas":
          return json(200, this.motoristas.filter(m => m.ativo).map(({ id, nome }) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome)));
        case "vincular_celular": {
          const m = this.motoristas.find(x => x.id === corpo.p_motorista && x.ativo);
          if (!m) return erro("motorista_inexistente");
          if (!this.senhaMaster) return erro("sem_senha_master");
          if (corpo.p_senha !== this.senhaMaster) return json(200, { ok: false });
          this.perfis.set(uid, { papel: "motorista", motorista_id: m.id });
          return json(200, { ok: true, motorista_id: m.id, nome: m.nome });
        }
        case "tem_senha_master": return json(200, !!this.senhaMaster);
        case "entrar_gestor": {
          if (perfil?.papel === "motorista") return erro("sessao_de_motorista");
          if (!this.senhaMaster) { if (String(corpo.p_senha || "").length < 4) return erro("senha_curta"); this.senhaMaster = corpo.p_senha; }
          else if (corpo.p_senha !== this.senhaMaster) return json(200, { ok: false });
          this.perfis.set(uid, { papel: "gestor" });
          return json(200, { ok: true });
        }
        case "definir_senha_master":
          if (!this.gestor(uid)) return erro("so_gestor");
          this.senhaMaster = corpo.p_nova; return route.fulfill({ status: 204, headers: cors });
        case "celulares_por_motorista": {
          if (!this.gestor(uid)) return json(200, []);
          const cont = {};
          for (const pf of this.perfis.values()) if (pf.papel === "motorista") cont[pf.motorista_id] = (cont[pf.motorista_id] || 0) + 1;
          return json(200, Object.entries(cont).map(([motorista_id, celulares]) => ({ motorista_id, celulares, ultimo: new Date().toISOString() })));
        }
        case "desvincular_celulares": {
          if (!this.gestor(uid)) return erro("so_gestor");
          let n = 0;
          for (const [k, pf] of this.perfis) if (pf.papel === "motorista" && pf.motorista_id === corpo.p_motorista) { this.perfis.delete(k); n++; }
          return json(200, n);
        }
      }
      return json(404, { message: "funcao desconhecida " + f });
    }

    // ---------- Tabelas ----------
    const tabela = p.slice("/rest/v1/".length);
    if (!["motoristas", "caminhoes"].includes(tabela)) return json(404, { message: "tabela desconhecida" });
    const linhas = this[tabela];
    const filtros = [...u.searchParams].filter(([k]) => !["select", "order", "columns"].includes(k));
    const passa = l => filtros.every(([k, v]) => String(l[k]) === v.replace(/^eq\./, ""));
    const gestor = this.gestor(uid);
    if (metodo === "GET") {
      const visiveis = gestor ? linhas : tabela === "caminhoes" && this.meuMotorista(uid) ? linhas : [];
      return json(200, visiveis.filter(passa));
    }
    if (!gestor) return json(403, { code: "42501", message: "new row violates row-level security policy" });
    if (metodo === "POST") {
      for (const novo of [].concat(corpo)) {
        if (tabela === "motoristas" && linhas.some(l => chaveNome(l.nome) === chaveNome(novo.nome))) return json(409, { code: "23505", message: "duplicate key value violates unique constraint" });
        if (tabela === "caminhoes" && !/^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/.test(novo.placa)) return json(400, { code: "23514", message: "check constraint" });
        linhas.push({ id: crypto.randomUUID(), ativo: true, ...novo });
      }
      return json(201);
    }
    if (metodo === "PATCH") { linhas.filter(passa).forEach(l => Object.assign(l, corpo)); return json(204); }
    return json(405, {});
  }
}
module.exports = { SupabaseFalso };
