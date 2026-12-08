/* Vistoria Amazonas — app web (PWA). Lógica do checklist vem do protótipo vistoria-caminhao.html. */

/* ---------- Regras (iguais ao protótipo) ---------- */
const TZ = "America/Fortaleza";
const fmtData = d => new Date(d).toLocaleDateString("pt-BR", { timeZone: TZ });
const fmtHora = d => new Date(d).toLocaleTimeString("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit" });
const fmtHM = d => fmtHora(d).slice(0, 5);
const fmtDuracao = ms => { const s = Math.max(0, Math.round(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const TIPOS_PROBLEMA_ = typeof TIPOS_PROBLEMA !== "undefined" ? TIPOS_PROBLEMA : [];
const vistaPorId = Object.fromEntries(VISTAS.map(v => [v.id, v]));
const itemPorId = Object.fromEntries(ITENS.map(i => [i.id, i]));
const vistaDoPonto = Object.fromEntries(VISTAS.flatMap(v => v.pontos.map(p => [p.id, v.id])));
const ativo = (i, momento) => i.momento === "AMBOS" || i.momento === momento;
const itensAtivos = momento => ITENS.filter(i => ativo(i, momento));

const ROTULO_VALOR = { OK: "OK", ATENCAO: "Atenção", DEFEITO: "Defeito", NIVEL_OK: "Nível OK", NIVEL_BAIXO: "Nível baixo", COMPLETADO: "Completei", NA: "Não tem" };
const classeValor = v => ({ OK: "ok", NIVEL_OK: "ok", COMPLETADO: "ok", ATENCAO: "atencao", NIVEL_BAIXO: "atencao", DEFEITO: "defeito", NA: "na" })[v] || "";

function problema(r) { return !!r && ["ATENCAO", "DEFEITO", "NIVEL_BAIXO"].includes(r.v); }
function faltando(i, resp) {
  const r = resp[i.id]; const f = [];
  if (!r || !r.v) return ["resposta"];
  if (r.v === "NA") return f;
  const precisaFoto = i.foto === "sempre" || (i.foto === "se_problema" && problema(r));
  if (precisaFoto && !r.foto) f.push("foto");
  if (problema(r) && i.tipo === "estado" && !r.tipoProb) f.push("tipo de problema");
  if (problema(r) && !(r.obs || "").trim()) f.push("observação");
  return f;
}

// Resumo final de uma vistoria (usado no resultado, histórico e relatório)
function resumo(v) {
  const ativos = itensAtivos(v.momento);
  const criticos = ativos.filter(i => i.critico && v.resp[i.id]?.v === "DEFEITO");
  const problemas = ativos.filter(i => problema(v.resp[i.id]));
  return { ativos, criticos, problemas, bloqueado: criticos.length > 0 };
}

const PLACA_RE = /^([A-Z]{3}[0-9][A-Z0-9][0-9]{2}|[A-Z]{3}-?[0-9]{4})$/;
const placaLimpa = p => String(p || "").toUpperCase().replace("-", "");
const placaValida = p => PLACA_RE.test(String(p || "").trim().toUpperCase());
const naFrota = p => FROTA.find(f => f.placa === placaLimpa(p));

/* ---------- Estado da tela ---------- */
const $ = s => document.querySelector(s);
const S = { v: null, vista: ORDEM[0], ponto: null, sheetEmpilhado: false };
const usuario = () => localStorage.getItem("vc.usuario") || "";

let salvarTimer;
function salvarDepois() { clearTimeout(salvarTimer); salvarTimer = setTimeout(salvarAgora, 300); }
function salvarAgora() { clearTimeout(salvarTimer); if (S.v && S.v.status === "rascunho") return Banco.salvarVistoria(S.v); }

/* ---------- Navegação (o botão "voltar" do celular funciona) ---------- */
// O código usa rotas como "/relatorio/ID" ou "/vistoria?p=PONTO"; no endereço elas viram nomes simples
// (#relatorio-ID, #ponto-p-le-porta), que funcionam também dentro de um artefato do Claude.
const pontoPorAncora = Object.fromEntries(Object.keys(vistaDoPonto).map(p => [p.toLowerCase().replace(/_/g, "-"), p]));
function paraAncora(rota) {
  const [caminho, busca] = rota.split("?");
  const partes = caminho.split("/").filter(Boolean);
  const p = new URLSearchParams(busca || "").get("p");
  if (p) return "ponto-" + p.toLowerCase().replace(/_/g, "-");
  return partes.join("-") || "inicio";
}
function ir(rota, trocar) { const a = paraAncora(rota); if (trocar) location.replace("#" + a); else location.hash = a; }
function mostrarTela(id) {
  document.querySelectorAll(".tela").forEach(t => t.hidden = t.id !== id);
}
async function rotear() {
  const a = location.hash.slice(1) || "inicio";
  const i = a.indexOf("-");
  const nome = i < 0 ? a : a.slice(0, i), resto = i < 0 ? "" : a.slice(i + 1);
  const params = new URLSearchParams();
  let partes = [nome, resto].filter(Boolean);
  if (nome === "ponto") { partes = ["vistoria"]; if (pontoPorAncora[resto]) params.set("p", pontoPorAncora[resto]); }

  if (partes[0] !== "motoristas") gestorLiberado = false;
  if (!["rotas", "rota"].includes(partes[0])) Rotas.sair();
  // Quem foi excluído pelo gestor precisa escolher o nome de novo.
  if (usuario() && !cadastrado(usuario())) localStorage.removeItem("vc.usuario");
  if (!usuario() && !["entrar", "motoristas", "gestor", "vincular", "rotas", "rota"].includes(partes[0])) return ir("/entrar", true);
  // Com servidor, a lista de motoristas é do gestor (no servidor), não mais deste celular.
  if (Nuvem.ativa && partes[0] === "motoristas") return ir("/gestor", true);
  if (partes[0] !== "resultado") esconderResultado();
  if (partes[0] !== "vistoria" || !params.get("p")) fecharSheetVisual();

  switch (partes[0]) {
    case "entrar": return telaEntrar();
    case "motoristas": return telaMotoristas();
    case "vincular": return telaVincular(resto);
    case "rotas": return Rotas.lista(resto);
    case "rota": return Rotas.editor(resto);
    case "gestor": {
      const sub = { motoristas: Gestor.motoristas, caminhoes: Gestor.caminhoes, senha: Gestor.senha }[resto];
      return (sub || Gestor.inicio)();
    }
    case "vistoria": {
      if (!S.v) S.v = await Banco.rascunho();
      if (!S.v) return ir("/inicio", true);
      await carregarFotosDaVistoria(S.v);
      telaVistoria();
      if (params.get("p")) abrirPonto(params.get("p"));
      return;
    }
    case "resultado": { await telaInicio(); return mostrarResultado(partes[1]); }
    case "relatorio": return telaRelatorio(partes[1]);
    default: return telaInicio();
  }
}
window.addEventListener("hashchange", rotear);

/* ---------- Motoristas cadastrados (lista guardada no celular) ---------- */
// O motorista entra tocando no próprio nome; assim o nome sai sempre igual em todas as vistorias.
// Só o gestor, com a senha master, adiciona ou remove nomes.
const chaveNome = n => String(n).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
function motoristas() {
  if (Nuvem.ativa) return Nuvem.motoristas().map(m => m.nome);
  const salvo = localStorage.getItem("vc.motoristas");
  if (salvo) return JSON.parse(salvo);
  // Primeira vez com esta versão: aproveita os nomes que já foram digitados neste celular.
  const antigos = JSON.parse(localStorage.getItem("vc.nomes") || "[]");
  const lista = [];
  [usuario(), ...antigos, ...MOTORISTAS].forEach(n => { n = String(n || "").trim(); if (n && !lista.some(x => chaveNome(x) === chaveNome(n))) lista.push(n); });
  lista.sort((x, y) => x.localeCompare(y, "pt-BR"));
  salvarMotoristas(lista);
  return lista;
}
function salvarMotoristas(lista) { localStorage.setItem("vc.motoristas", JSON.stringify(lista)); }
// Com servidor: só vale o nome a que ESTE celular foi vinculado pelo gestor (senha master).
const cadastrado = nome => Nuvem.ativa
  ? chaveNome(Nuvem.vinculo()?.nome || "") === chaveNome(nome)
  : motoristas().some(n => chaveNome(n) === chaveNome(nome));

/* ---------- Senha master (guardada só como "impressão digital" SHA-256, nunca a senha em si) ---------- */
function sha256(texto) {
  const K = [], H = [];
  for (let n = 2, c = 0; c < 64; n++) {
    if ([...Array(n).keys()].slice(2).some(d => n % d === 0)) continue;
    if (c < 8) H[c] = (Math.pow(n, 1 / 2) % 1) * 2 ** 32 | 0;
    K[c++] = (Math.pow(n, 1 / 3) % 1) * 2 ** 32 | 0;
  }
  const bytes = [...new TextEncoder().encode(texto)], len = bytes.length * 8;
  bytes.push(0x80); while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i > 3 ? 0 : (len >>> (i * 8)) & 255);
  const r = (x, n) => (x >>> n) | (x << (32 - n));
  for (let o = 0; o < bytes.length; o += 64) {
    const w = [];
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = (bytes[o + i * 4] << 24) | (bytes[o + i * 4 + 1] << 16) | (bytes[o + i * 4 + 2] << 8) | bytes[o + i * 4 + 3];
      else { const s0 = r(w[i - 15], 7) ^ r(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = r(w[i - 2], 17) ^ r(w[i - 2], 19) ^ (w[i - 2] >>> 10); w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0; }
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((x, i) => H[i] = (H[i] + x) | 0);
  }
  return H.map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
}
const masterSalvo = () => JSON.parse(localStorage.getItem("vc.master") || "null");
function criarMaster(senha) {
  const sal = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, "0")).join("");
  localStorage.setItem("vc.master", JSON.stringify({ sal, hash: sha256(sal + senha) }));
}
const conferirMaster = senha => { const m = masterSalvo(); return !!m && sha256(m.sal + senha) === m.hash; };
let gestorLiberado = false; // vale só enquanto estiver na tela de motoristas

/* ---------- Entrar ---------- */
let buscandoNomes = false; // true só enquanto a lista do servidor ainda não respondeu
function telaEntrar() {
  mostrarTela("tela-login");
  // Com servidor: busca a lista atualizada (quem o gestor cadastrou no computador aparece aqui).
  buscandoNomes = Nuvem.ativa;
  desenharNomes();
  if (Nuvem.ativa) Nuvem.atualizar().then(() => { buscandoNomes = false; desenharNomes(); }).catch(e => {
    buscandoNomes = false;
    console.warn(e);
    if (!motoristas().length) $("#lista-nomes").innerHTML = `<li class="vazio">${esc(Nuvem.mensagem(e))}<br>Na primeira vez, o celular precisa de internet para buscar a lista de motoristas.</li>`;
  });
}
function desenharNomes() {
  if ($("#tela-login").hidden) return;
  const lista = motoristas(), atual = Nuvem.ativa ? Nuvem.vinculo()?.nome || "" : usuario();
  $("#lista-nomes").innerHTML = lista.length
    ? lista.map(n => `<li><button data-nome="${esc(n)}" class="${chaveNome(n) === chaveNome(atual) ? "atual" : ""}"><span class="inicial" aria-hidden="true">${esc(n.trim()[0].toUpperCase())}</span><span>${esc(n)}</span>${Nuvem.ativa && chaveNome(n) === chaveNome(atual) ? `<small class="vinculado">este celular</small>` : ""}</button></li>`).join("")
    : Nuvem.ativa && buscandoNomes ? `<li class="vazio">Buscando motoristas…</li>`
    : Nuvem.ativa ? `<li class="vazio">Nenhum motorista cadastrado ainda.<br>O gestor cadastra os nomes na "Área do gestor".</li>`
    : `<li class="vazio">Nenhum motorista cadastrado neste celular.<br>O gestor precisa cadastrar os nomes em "Gerenciar motoristas".</li>`;
}
$("#lista-nomes").addEventListener("click", e => {
  const b = e.target.closest("button[data-nome]"); if (!b) return;
  if (Nuvem.ativa && !cadastrado(b.dataset.nome)) {
    // Celular ainda não vinculado a este motorista: o gestor digita a senha master uma vez.
    const m = Nuvem.motoristas().find(x => x.nome === b.dataset.nome);
    return ir("/vincular/" + m.id);
  }
  localStorage.setItem("vc.usuario", b.dataset.nome);
  ir("/inicio", true);
});
$("#btn-gerenciar").onclick = () => ir(Nuvem.ativa ? "/gestor" : "/motoristas");
$("#btn-rotas").onclick = () => ir("/rotas");
if (Nuvem.ativa) $("#btn-gerenciar").textContent = "Área do gestor";

/* ---------- Vincular este celular a um motorista (com servidor) ---------- */
function telaVincular(id) {
  const m = Nuvem.motoristas().find(x => x.id === id);
  if (!m) return ir("/entrar", true);
  mostrarTela("tela-painel");
  $("#painel-titulo").textContent = m.nome;
  $("#painel-sub").textContent = "Primeira vez neste celular";
  $("#painel-acao").innerHTML = "";
  $("#painel-voltar").onclick = () => ir("/entrar");
  $("#painel-corpo").innerHTML = `<form class="cartao" id="form-vincular" autocomplete="off">
      <div class="vincular-icone" aria-hidden="true">📱🔒</div>
      <p class="aviso-master">Para <b>${esc(m.nome)}</b> entrar neste celular, o <b>gestor</b> digita a senha master <b>uma única vez</b>. Depois o celular lembra sozinho.</p>
      <div class="campo"><label for="v-senha">Senha master (gestor)</label><input id="v-senha" type="password" inputmode="numeric" required autocomplete="off"></div>
      <button class="btn-grande" type="submit">Vincular este celular</button>
    </form>`;
  $("#form-vincular").onsubmit = async e => {
    e.preventDefault();
    const b = $("#form-vincular button"); b.disabled = true; b.textContent = "Conferindo…";
    try {
      if (!await Nuvem.vincular(m.id, $("#v-senha").value)) { $("#v-senha").value = ""; $("#v-senha").focus(); return toast("Senha master errada."); }
      localStorage.setItem("vc.usuario", m.nome);
      if (navigator.vibrate) navigator.vibrate(60);
      toast(`Pronto! Este celular agora é de ${m.nome}.`);
      ir("/inicio", true);
    } catch (err) { toast(Nuvem.mensagem(err)); }
    finally { b.disabled = false; b.textContent = "Vincular este celular"; }
  };
  $("#v-senha").focus();
}
$("#btn-sair").onclick = () => ir("/entrar");

/* ---------- Gerenciar motoristas (gestor) ---------- */
function telaMotoristas() {
  mostrarTela("tela-motoristas");
  const corpo = $("#motoristas-corpo");
  if (!masterSalvo()) {
    corpo.innerHTML = `<form class="cartao" id="form-master" autocomplete="off">
      <p class="aviso-master">Primeiro acesso: crie a <b>senha master</b>. Só quem souber essa senha poderá adicionar ou excluir motoristas neste celular. Anote em lugar seguro: ela não pode ser recuperada.</p>
      <div class="campo"><label for="m-senha1">Nova senha master</label><input id="m-senha1" type="password" inputmode="numeric" minlength="4" required autocomplete="new-password"></div>
      <div class="campo"><label for="m-senha2">Repita a senha</label><input id="m-senha2" type="password" inputmode="numeric" minlength="4" required autocomplete="new-password"><small>Pelo menos 4 caracteres.</small></div>
      <button class="btn-grande" type="submit">Criar senha e continuar</button>
    </form>`;
    $("#form-master").onsubmit = e => {
      e.preventDefault();
      const s1 = $("#m-senha1").value, s2 = $("#m-senha2").value;
      if (s1.length < 4) return toast("A senha precisa ter pelo menos 4 caracteres.");
      if (s1 !== s2) return toast("As duas senhas não são iguais. Digite de novo.");
      criarMaster(s1); gestorLiberado = true; toast("Senha master criada."); telaMotoristas();
    };
    return $("#m-senha1").focus();
  }
  if (!gestorLiberado) {
    corpo.innerHTML = `<form class="cartao" id="form-master" autocomplete="off">
      <div class="campo"><label for="m-senha">Senha master</label><input id="m-senha" type="password" inputmode="numeric" required autocomplete="current-password"></div>
      <button class="btn-grande" type="submit">Entrar como gestor</button>
    </form>`;
    $("#form-master").onsubmit = e => {
      e.preventDefault();
      if (!conferirMaster($("#m-senha").value)) { $("#m-senha").value = ""; return toast("Senha master errada."); }
      gestorLiberado = true; telaMotoristas();
    };
    return $("#m-senha").focus();
  }
  const lista = motoristas();
  corpo.innerHTML = `<form class="cartao" id="form-novo" autocomplete="off">
      <div class="campo"><label for="novo-nome">Adicionar motorista</label><input id="novo-nome" placeholder="Nome e sobrenome" autocapitalize="words" required minlength="3"></div>
      <button class="btn-grande" type="submit">Adicionar</button>
    </form>
    <h2 class="titulo-secao">Cadastrados (${lista.length})</h2>
    <ul class="lista-gestor">${lista.length ? lista.map(n => `<li><span>${esc(n)}</span><button class="excluir" data-excluir="${esc(n)}" aria-label="Excluir ${esc(n)}">Excluir</button></li>`).join("") : `<li class="vazio">Nenhum motorista ainda.</li>`}</ul>`;
  $("#form-novo").onsubmit = e => {
    e.preventDefault();
    const nome = $("#novo-nome").value.trim().replace(/\s+/g, " ");
    if (nome.length < 3) return toast("Digite o nome (pelo menos 3 letras).");
    if (cadastrado(nome)) return toast(`${nome} já está cadastrado.`);
    const nova = [...motoristas(), nome].sort((x, y) => x.localeCompare(y, "pt-BR"));
    salvarMotoristas(nova); toast(`${nome} adicionado.`); telaMotoristas(); $("#novo-nome").focus();
  };
  corpo.querySelectorAll("[data-excluir]").forEach(b => b.onclick = async () => {
    const nome = b.dataset.excluir;
    if (!await perguntar(`Excluir ${nome}? Ele não vai mais conseguir entrar neste celular. As vistorias que ele já fez continuam no histórico.`, "Excluir")) return;
    salvarMotoristas(motoristas().filter(n => n !== nome));
    if (chaveNome(usuario()) === chaveNome(nome)) localStorage.removeItem("vc.usuario");
    toast(`${nome} excluído.`); telaMotoristas();
  });
}
$("#motoristas-voltar").onclick = () => { gestorLiberado = false; ir(usuario() ? "/inicio" : "/entrar"); };

/* ---------- Início + histórico ---------- */
async function telaInicio() {
  mostrarTela("tela-inicio");
  $("#inicio-nome").textContent = usuario();
  const [rasc, todas] = await Promise.all([Banco.rascunho(), Banco.vistorias()]);
  if (rasc) {
    const at = itensAtivos(rasc.momento), feitos = at.filter(i => !faltando(i, rasc.resp).length).length;
    $("#cartao-rascunho").innerHTML = `<div class="rascunho">
      <b>Vistoria de ${rasc.momento === "SAIDA" ? "saída" : "retorno"} em andamento</b>
      <p>${esc(rasc.placa || "Sem placa")} · ${esc(rasc.motorista)} · começou ${fmtData(rasc.inicio)} às ${fmtHM(rasc.inicio)} · ${feitos} de ${at.length} itens</p>
      <div class="acoes"><button class="continuar" id="btn-continuar">Continuar</button><button class="descartar" id="btn-descartar">Descartar</button></div>
    </div>`;
    $("#btn-continuar").onclick = () => { S.v = rasc; ir("/vistoria"); };
    $("#btn-descartar").onclick = async () => {
      if (!await perguntar("Descartar a vistoria em andamento? As respostas e fotos dela serão apagadas.", "Descartar")) return;
      await Banco.apagarVistoria(rasc.id); S.v = null; telaInicio();
    };
  } else $("#cartao-rascunho").innerHTML = "";

  const fin = todas.filter(v => v.status === "finalizada");
  $("#historico").innerHTML = fin.length ? fin.map(v => {
    const r = resumo(v);
    const selo = r.bloqueado ? `<span class="selo bloqueado">Bloqueado</span>` : r.problemas.length ? `<span class="selo atencao">${r.problemas.length} atenção</span>` : `<span class="selo liberado">${v.momento === "SAIDA" ? "Liberado" : "OK"}</span>`;
    return `<li><button data-rel="${v.id}"><span class="mini-placa">${esc(v.placa)}</span><span>${v.momento === "SAIDA" ? "Saída" : "Retorno"} · ${fmtData(v.fim)} ${fmtHM(v.fim)}<small>${esc(v.motorista)}</small></span>${selo}</button></li>`;
  }).join("") : `<li class="vazio">Nenhuma vistoria finalizada ainda.</li>`;
}
document.addEventListener("click", async e => {
  const nova = e.target.closest("[data-nova]");
  if (nova) {
    const rasc = await Banco.rascunho();
    if (rasc && !await perguntar("Já existe uma vistoria em andamento. Descartar ela e começar outra?", "Descartar")) return;
    if (rasc) await Banco.apagarVistoria(rasc.id);
    const placa = localStorage.getItem("vc.placa") || FROTA[0]?.placa || "";
    S.v = {
      id: "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      status: "rascunho", momento: nova.dataset.nova, motorista: usuario(),
      placa, modelo: localStorage.getItem("vc.modelo") || naFrota(placa)?.modelo || "",
      inicio: Date.now(), resp: {},
    };
    S.vista = ORDEM[0];
    await Banco.salvarVistoria(S.v);
    ir("/vistoria");
  }
  const rel = e.target.closest("[data-rel]");
  if (rel) ir("/relatorio/" + rel.dataset.rel);
});

/* ---------- Vistoria (protótipo) ---------- */
async function carregarFotosDaVistoria(v) {
  await Promise.all(Object.values(v.resp).filter(r => r.foto).map(r => Fotos.url(r.foto)));
}
const itensDoPonto = pid => ITENS.filter(i => i.ponto === pid && ativo(i, S.v.momento));
const pontosDaVista = vid => vistaPorId[vid].pontos.filter(p => itensDoPonto(p.id).length);
const completo = i => faltando(i, S.v.resp).length === 0;
function statusPonto(pid) {
  const its = itensDoPonto(pid);
  if (its.some(i => S.v.resp[i.id]?.v === "DEFEITO")) return "defeito";
  if (its.some(i => problema(S.v.resp[i.id]))) return "atencao";
  if (its.every(completo)) return "ok";
  return "pendente";
}
const rot = st => ({ ok: "verificado", pendente: "falta verificar", atencao: "com atenção", defeito: "com defeito" })[st];
function identOk() { return S.v.motorista && placaValida(S.v.placa) && (S.v.modelo || "").trim().length >= 3; }

function telaVistoria() {
  mostrarTela("tela-vistoria");
  const v = S.v;
  $("#id-data").textContent = fmtData(v.inicio);
  $("#id-hora").textContent = fmtHM(v.inicio);
  $("#motorista-fixo").textContent = v.motorista;
  $("#placa-in").value = v.placa;
  $("#modelo-in").value = v.modelo;
  $("#modelos").innerHTML = MODELOS.map(m => `<option value="${esc(m)}">`).join("");
  $("#m-saida").setAttribute("aria-pressed", v.momento === "SAIDA");
  $("#m-retorno").setAttribute("aria-pressed", v.momento === "RETORNO");
  atualizarPlaca();
  render();
  atualizarRelogio();
}

function render() {
  if (!S.v) return;
  const ativos = itensAtivos(S.v.momento), feitos = ativos.filter(completo).length;
  $("#prog-n").textContent = `${feitos} de ${ativos.length}`;
  $("#prog-barra").style.width = (feitos / ativos.length * 100) + "%";
  const idOk = identOk();
  $("#finalizar").disabled = feitos !== ativos.length || !idOk;
  $("#finalizar").textContent = !idOk ? "Preencha placa e modelo" : feitos === ativos.length ? "Finalizar vistoria" : `Faltam ${ativos.length - feitos} itens`;

  $("#vistas").innerHTML = ORDEM.map(id => {
    const ps = pontosDaVista(id), ok = ps.filter(p => statusPonto(p.id) !== "pendente").length;
    return `<button class="vista-btn" role="tab" aria-selected="${id === S.vista}" data-v="${id}">${vistaPorId[id].nome.replace(/ \(.*\)/, "")}<span class="n ${ok === ps.length ? "feito" : ""}">${ok === ps.length ? "✓" : ok + "/" + ps.length}</span></button>`;
  }).join("");

  const v = vistaPorId[S.vista], ps = pontosDaVista(S.vista);
  $("#vista-titulo").textContent = v.nome;
  $("#diagrama").innerHTML = DESENHOS[S.vista]() + ps.map((p, k) => {
    const st = statusPonto(p.id);
    return `<button class="hot ${st}" style="left:${p.x}%;top:${p.y}%" data-p="${p.id}" aria-label="${k + 1}. ${p.nome}: ${rot(st)}">${st === "ok" ? "✓" : st === "defeito" ? "✕" : st === "atencao" ? "!" : k + 1}</button>`;
  }).join("");
  $("#lista-pontos").innerHTML = ps.map((p, k) => {
    const st = statusPonto(p.id), its = itensDoPonto(p.id);
    return `<li><button data-p="${p.id}"><span class="num ${st}">${k + 1}</span><span>${p.nome}<small>${its.filter(completo).length} de ${its.length} · ${rot(st)}</small></span><span class="seta">›</span></button></li>`;
  }).join("");
}

function abrirPonto(pid) {
  if (!vistaDoPonto[pid] || !itensDoPonto(pid).length) return;
  S.ponto = pid; S.vista = vistaDoPonto[pid];
  const p = vistaPorId[S.vista].pontos.find(x => x.id === pid);
  $("#sheet-titulo").textContent = p.nome;
  $("#sheet-sub").textContent = vistaPorId[S.vista].nome;
  renderSheet();
  $("#sheet-corpo").scrollTop = 0;
  $("#veu").classList.add("aberto"); $("#sheet").classList.add("aberto");
  render();
}
function fecharSheetVisual() {
  if (!S.ponto) return;
  $("#veu").classList.remove("aberto"); $("#sheet").classList.remove("aberto");
  S.ponto = null; render();
}
function fecharSheet() {
  if (S.sheetEmpilhado) { S.sheetEmpilhado = false; history.back(); }
  else ir("/vistoria", true);
}

function renderSheet() {
  const its = itensDoPonto(S.ponto);
  $("#sheet-corpo").innerHTML = its.map(i => {
    const r = S.v.resp[i.id] || {};
    let ops = i.tipo === "nivel"
      ? [["NIVEL_OK", "OK", "✓", "ok"], ["NIVEL_BAIXO", "Baixo", "!", "atencao"], ["COMPLETADO", "Completei", "⛽", "ok"]]
      : [["OK", "OK", "✓", "ok"], ["ATENCAO", "Atenção", "!", "atencao"], ["DEFEITO", "Defeito", "✕", "defeito"]];
    if (i.opcional_por_veiculo) ops = [...ops, ["NA", "Não tem", "–", "na"]];
    const precisaFoto = i.foto === "sempre" || (i.foto === "se_problema" && problema(r));
    const falta = r.v ? faltando(i, S.v.resp) : [];
    const thumb = r.foto && Fotos.urlPronta(r.foto);
    return `<div class="item" data-i="${i.id}">
      <div class="item-nome">${i.critico ? '<span class="critico">Crítico</span>' : ""}<span>${i.nome}</span></div>
      ${i.ajuda ? `<p class="ajuda">${i.ajuda}</p>` : ""}
      <div class="opcoes ${ops.length === 4 ? "quatro" : ""}">${ops.map(([v, t, ic, c]) => `<button class="v-${c}" aria-pressed="${r.v === v}" data-set="${v}"><span>${ic}</span>${t}</button>`).join("")}</div>
      ${(r.v !== "NA" && (precisaFoto || problema(r))) ? `<div class="detalhe">
        ${problema(r) && i.tipo === "estado" ? `<label>Qual o problema?</label><div class="chips">${TIPOS_PROBLEMA_.map(t => `<button aria-pressed="${r.tipoProb === t}" data-tp="${t}">${t}</button>`).join("")}</div>` : ""}
        ${precisaFoto ? `<div class="foto-linha"><label class="foto-btn">📷 ${r.foto ? "Tirar outra" : "Tirar foto"}<input type="file" accept="image/*" capture="environment" data-foto></label>${thumb ? `<img class="thumb" src="${thumb}" alt="Foto tirada">` : ""}</div>` : ""}
        ${problema(r) ? `<div><label for="obs-${i.id}">O que você viu?</label><textarea id="obs-${i.id}" data-obs placeholder="Ex.: amassado de uns 10 cm na porta, perto da maçaneta">${esc(r.obs || "")}</textarea></div>` : ""}
      </div>` : ""}
      ${r.em ? `<p class="ajuda">Respondido às ${fmtHora(r.em)}</p>` : ""}${falta.length ? `<p class="falta">Falta: ${falta.join(", ")}</p>` : ""}
    </div>`;
  }).join("");
}

document.addEventListener("click", e => {
  if (!S.v || $("#tela-vistoria").hidden) return;
  const t = e.target.closest("button"); if (!t) return;
  if (t.dataset.v) { S.vista = t.dataset.v; render(); return; }
  if (t.dataset.p) { S.sheetEmpilhado = true; ir("/vistoria?p=" + t.dataset.p); return; }
  const item = t.closest(".item");
  if (item && t.dataset.set) {
    const r = S.v.resp[item.dataset.i] ||= {};
    r.v = t.dataset.set; r.em = Date.now();
    if (!problema(r)) delete r.tipoProb;
    salvarDepois(); renderSheet(); return;
  }
  if (item && t.dataset.tp) { S.v.resp[item.dataset.i].tipoProb = t.dataset.tp; salvarDepois(); renderSheet(); return; }
});
document.addEventListener("input", e => {
  if (!e.target.matches("[data-obs]")) return;
  const id = e.target.closest(".item").dataset.i;
  S.v.resp[id].obs = e.target.value; salvarDepois();
  const f = faltando(itemPorId[id], S.v.resp), p = e.target.closest(".item").querySelector(".falta");
  if (p) { if (f.length) p.textContent = "Falta: " + f.join(", "); else p.remove(); }
});
document.addEventListener("change", async e => {
  if (!e.target.matches("[data-foto]") || !e.target.files[0]) return;
  const itemId = e.target.closest(".item").dataset.i, item = itemPorId[itemId], v = S.v;
  toast("Salvando foto…");
  try {
    const agora = Date.now();
    const blob = await Fotos.preparar(e.target.files[0], `${fmtData(agora)} ${fmtHora(agora)} · ${placaLimpa(v.placa)} · ${item.nome}`);
    const id = `${v.id}-${itemId}-${agora}`;
    await Banco.salvarFoto({ id, vistoriaId: v.id, itemId, blob, em: agora });
    const r = v.resp[itemId] ||= {};
    if (r.foto) Banco.apagarFoto(r.foto);
    r.foto = id;
    Fotos.guardarUrl(id, blob);
    await salvarAgora();
    renderSheet();
    toast(`Foto salva · ${fmtData(agora)} ${fmtHora(agora)} · ${placaLimpa(v.placa)}`);
  } catch (err) {
    console.error(err); toast("Não consegui salvar a foto. Tente de novo.");
  }
});
$("#veu").onclick = fecharSheet; $("#sheet-fechar").onclick = fecharSheet;
document.addEventListener("keydown", e => { if (e.key === "Escape" && S.ponto) fecharSheet(); });
function setMomento(m) {
  S.v.momento = m;
  $("#m-saida").setAttribute("aria-pressed", m === "SAIDA"); $("#m-retorno").setAttribute("aria-pressed", m === "RETORNO");
  salvarDepois(); render();
}
$("#m-saida").onclick = () => setMomento("SAIDA"); $("#m-retorno").onclick = () => setMomento("RETORNO");
$("#vistoria-voltar").onclick = async () => { await salvarAgora(); ir("/inicio"); };

function atualizarPlaca() {
  const v = $("#placa-in").value;
  $("#placa-topo").textContent = placaLimpa(v) || "-------";
  const ok = placaValida(v);
  $("#placa-in").setAttribute("aria-invalid", String(!ok && v.length >= 7));
  const m = $("#placa-msg"); m.className = ok || v.length < 7 ? "" : "erro";
  m.textContent = ok ? (naFrota(v) ? "Placa cadastrada" : "Placa fora do cadastro: avise o gestor") : (v.length >= 7 ? "Formato inválido (AAA0A00)" : "Confira ou digite");
}
$("#placa-in").addEventListener("input", e => {
  const v = e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""); e.target.value = v;
  S.v.placa = v;
  const f = naFrota(v);
  if (f && !S.v.modelo) { S.v.modelo = f.modelo; $("#modelo-in").value = f.modelo; }
  atualizarPlaca(); salvarDepois(); render();
});
$("#modelo-in").addEventListener("input", e => { S.v.modelo = e.target.value; salvarDepois(); render(); });

$("#finalizar").onclick = async () => {
  const v = S.v;
  v.placa = placaLimpa(v.placa); v.modelo = v.modelo.trim();
  v.status = "finalizada"; v.fim = Date.now();
  const r = resumo(v);
  v.resultado = r.bloqueado ? "bloqueado" : "liberado";
  await Banco.salvarVistoria(v);
  localStorage.setItem("vc.placa", v.placa); localStorage.setItem("vc.modelo", v.modelo);
  S.v = null;
  ir("/resultado/" + v.id, true);
};

/* ---------- Resultado (tela verde/vermelha do protótipo) ---------- */
function linhasIdent(v) {
  return `<dt>Data</dt><dd>${fmtData(v.inicio)}</dd><dt>Início</dt><dd>${fmtHora(v.inicio)}</dd><dt>Fim</dt><dd>${fmtHora(v.fim)}</dd><dt>Motorista</dt><dd>${esc(v.motorista)}</dd><dt>Placa</dt><dd>${esc(v.placa)}</dd><dt>Modelo</dt><dd>${esc(v.modelo)}</dd><dt>Duração</dt><dd>${fmtDuracao(v.fim - v.inicio)}</dd>`;
}
async function mostrarResultado(id) {
  const v = await Banco.vistoria(id);
  if (!v) return ir("/inicio", true);
  const r = resumo(v), el = $("#resultado");
  const acoes = `<div class="acoes"><button class="cheio" data-acao="pdf">Enviar relatório ao gestor (PDF)</button><button data-acao="ver">Ver relatório</button><button data-acao="inicio">Voltar ao início</button></div>`;
  if (r.bloqueado) {
    el.className = "resultado bloq";
    el.innerHTML = `<div class="icone">⛔</div><h2>${v.momento === "SAIDA" ? "Não saia com este caminhão" : "Caminhão precisa de conserto"}</h2><p>Problema grave em:</p><ul>${r.criticos.map(i => `<li>${i.nome}</li>`).join("")}</ul><p>Envie o relatório ao gestor. Ele libera o caminhão depois do conserto.</p><dl>${linhasIdent(v)}<dt>Itens com problema</dt><dd>${r.problemas.length}</dd></dl>${acoes}`;
  } else {
    el.className = "resultado ok";
    el.innerHTML = `<div class="icone">✓</div><h2>${v.momento === "SAIDA" ? "Caminhão liberado. Boa viagem!" : "Retorno registrado. Bom descanso!"}</h2><p>${r.problemas.length ? `${r.problemas.length} item(ns) com atenção. Envie o relatório ao gestor.` : "Tudo certo com o caminhão."}</p><dl>${linhasIdent(v)}<dt>Itens verificados</dt><dd>${r.ativos.length}</dd></dl>${acoes}`;
  }
  el.querySelector("[data-acao=pdf]").onclick = () => Relatorio.compartilhar(v);
  el.querySelector("[data-acao=ver]").onclick = () => ir("/relatorio/" + v.id, true);
  el.querySelector("[data-acao=inicio]").onclick = () => ir("/inicio", true);
  el.querySelector("button").focus();
}
function esconderResultado() { $("#resultado").className = "resultado"; }

/* ---------- Relatório ---------- */
async function telaRelatorio(id) {
  const v = await Banco.vistoria(id);
  if (!v || v.status !== "finalizada") return ir("/inicio", true);
  mostrarTela("tela-relatorio");
  $("#relatorio-titulo").textContent = `${v.placa} · ${v.momento === "SAIDA" ? "Saída" : "Retorno"} ${fmtData(v.fim)}`;
  await carregarFotosDaVistoria(v);
  $("#relatorio").innerHTML = Relatorio.html(v);
  $("#btn-compartilhar").onclick = () => Relatorio.compartilhar(v);
  $("#btn-excluir").onclick = async () => {
    if (!await perguntar("Apagar esta vistoria do celular? Não dá para desfazer.", "Apagar")) return;
    await Banco.apagarVistoria(v.id); toast("Vistoria apagada."); ir("/inicio", true);
  };
  window.scrollTo(0, 0);
}
$("#relatorio-voltar").onclick = () => ir("/inicio");

/* ---------- Utilidades ---------- */
// Pergunta Sim/Cancelar desenhada na própria tela (confirm() do navegador não funciona em todo lugar).
function perguntar(texto, sim = "Sim") {
  return new Promise(ok => {
    const caixa = $("#pergunta");
    $("#pergunta-texto").textContent = texto; $("#pergunta-sim").textContent = sim;
    caixa.hidden = false; $("#pergunta-nao").focus();
    const fim = r => { caixa.hidden = true; $("#pergunta-sim").onclick = $("#pergunta-nao").onclick = caixa.onclick = null; ok(r); };
    $("#pergunta-sim").onclick = () => fim(true);
    $("#pergunta-nao").onclick = () => fim(false);
    caixa.onclick = e => { if (e.target === caixa) fim(false); };
  });
}
let tt; function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("on"); clearTimeout(tt); tt = setTimeout(() => t.classList.remove("on"), 2400); }
function atualizarRelogio() { if (S.v && !$("#tela-vistoria").hidden) $("#tempo").textContent = fmtDuracao(Date.now() - S.v.inicio); }
setInterval(atualizarRelogio, 1000);
document.addEventListener("visibilitychange", () => { if (document.hidden) salvarAgora(); });

if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
if ("serviceWorker" in navigator && window.isSecureContext && !window.ReactNativeWebView) navigator.serviceWorker.register("sw.js").catch(() => {});
rotear();
if (Nuvem.ativa && usuario()) Nuvem.atualizar().then(() => { if (!cadastrado(usuario())) rotear(); }).catch(() => {});
