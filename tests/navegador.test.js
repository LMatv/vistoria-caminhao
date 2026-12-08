// Testes no navegador (Chromium headless): rodar com  npm test
// 1) Sem servidor (config.js vazio): o app continua igual — entrar, vistoria completa com fotos e PDF.
// 2) Com servidor (Supabase simulado): gestor cadastra no "computador", aparece no "celular",
//    celular novo só entra com a senha master, e a vistoria funciona sem internet.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http"), fs = require("node:fs"), path = require("node:path");
const { chromium } = require("playwright");
const { SupabaseFalso } = require("./supabase-falso");

const APP = path.join(__dirname, "..", "app");
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2" };
// 1x1 PNG verde: serve de "foto" do teste
const FOTO = { name: "foto.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") };

let servidor, base, navegador;
before(async () => {
  servidor = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p.endsWith("/")) p += "index.html";
    const arq = path.join(APP, path.normalize(p));
    fs.readFile(arq, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { "Content-Type": TIPOS[path.extname(arq)] || "application/octet-stream" }); res.end(d); });
  });
  await new Promise(ok => servidor.listen(0, "127.0.0.1", ok));
  base = `http://localhost:${servidor.address().port}/`;
  navegador = await chromium.launch();
});
after(async () => { await navegador?.close(); servidor?.close(); });

async function novoCelular({ nuvem } = {}) {
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
  if (nuvem) {
    await ctx.route("**/js/config.js", r => r.fulfill({ contentType: "text/javascript", body: `const CONFIG = { supabaseUrl: "${nuvem.url}", supabaseAnon: "anon-teste", googleMapsKey: "" };` }));
    await ctx.route(nuvem.url + "/**", r => nuvem.atender(r));
  }
  const page = await ctx.newPage();
  const erros = [];
  page.on("pageerror", e => erros.push(e.message));
  page.erros = erros;
  return { ctx, page };
}
const toast = page => page.locator("#toast.on");

// Mapa simulado (OpenStreetMap): acha endereços conhecidos e devolve a ordem invertida, 1 km / 5 min por trecho.
async function mapaFalso(ctx) {
  const cors = { "Access-Control-Allow-Origin": "*" };
  await ctx.route("https://nominatim.openstreetmap.org/**", r => {
    const q = new URL(r.request().url()).searchParams.get("q");
    const achou = !/Inventada/.test(q);
    r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify(achou ? [{ lat: "-3.73", lon: "-38.50", display_name: q, address: { house_number: "1" } }] : []) });
  });
  await ctx.route("https://router.project-osrm.org/**", r => {
    const u = new URL(r.request().url()), n = u.pathname.split("/").pop().split(";").length;
    const corpo = u.pathname.startsWith("/trip")
      ? { code: "Ok", waypoints: Array.from({ length: n }, (_, k) => ({ waypoint_index: k === 0 ? 0 : n - k })), trips: [{ distance: n * 1000, duration: n * 300, legs: Array.from({ length: n }, () => ({ distance: 1000, duration: 300 })) }] }
      : { code: "Ok", routes: [{ distance: (n - 1) * 1500, duration: (n - 1) * 400 }] };
    r.fulfill({ headers: cors, contentType: "application/json", body: JSON.stringify(corpo) });
  });
}

// Preenche a vistoria inteira pela tela: cada ponto, cada item "OK" e foto quando pede.
async function fazerVistoria(page, placa = "PNX2A61") {
  await page.locator("[data-nova=SAIDA]").click();
  await page.locator("#tela-vistoria").waitFor();
  await page.fill("#placa-in", placa);
  if (!(await page.inputValue("#modelo-in"))) await page.fill("#modelo-in", "VW Delivery 11.180");
  const vistas = await page.locator("#vistas button").count();
  for (let v = 0; v < vistas; v++) {
    await page.locator("#vistas button").nth(v).click();
    const pontos = await page.locator("#lista-pontos button").count();
    for (let k = 0; k < pontos; k++) {
      await page.locator("#lista-pontos button").nth(k).click();
      await page.locator("#sheet.aberto").waitFor();
      const itens = page.locator("#sheet-corpo .item");
      const n = await itens.count();
      for (let i = 0; i < n; i++) {
        await itens.nth(i).locator("[data-set]").first().click();
        const foto = itens.nth(i).locator("[data-foto]");
        if (await foto.count()) {
          await foto.setInputFiles(FOTO);
          await itens.nth(i).locator("img.thumb").waitFor();
        }
      }
      await page.click("#sheet-fechar");
      await page.locator("#sheet.aberto").waitFor({ state: "detached" }).catch(() => {});
      await page.waitForFunction(() => !document.querySelector("#sheet").classList.contains("aberto"));
    }
  }
  await page.waitForFunction(() => !document.querySelector("#finalizar").disabled);
  await page.click("#finalizar");
  await page.locator("#resultado.ok").waitFor();
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#resultado [data-acao=pdf]")]);
  const arquivo = await download.path();
  const pdf = fs.readFileSync(arquivo);
  assert.equal(pdf.subarray(0, 4).toString(), "%PDF", "o PDF da vistoria foi gerado");
  assert.ok(pdf.length > 3000, "PDF com conteúdo (fotos)");
}

test("sem servidor: o app funciona como antes (entrar, vistoria completa, PDF)", async () => {
  const { ctx, page } = await novoCelular();
  await page.goto(base);
  await page.click("#btn-gerenciar");
  await page.fill("#m-senha1", "1234"); await page.fill("#m-senha2", "1234");
  await page.click("#form-master button");
  await page.fill("#novo-nome", "Carlos Lima");
  await page.click("#form-novo button");
  await page.click("#motoristas-voltar");
  await page.click("#lista-nomes button[data-nome='Carlos Lima']");
  await page.locator("#inicio-nome", { hasText: "Carlos Lima" }).waitFor();
  assert.equal(await page.locator("#tela-painel").isHidden(), true);
  await fazerVistoria(page);
  assert.deepEqual(page.erros, []);
  await ctx.close();
});

test("aba Rotas: só o gerente entra (senha master) e monta a rota do motorista", async () => {
  const { ctx, page } = await novoCelular();
  await page.goto(base);
  // Sem senha master ainda: a aba manda criar
  await page.click("#btn-rotas");
  await page.locator("#r-criar").click();
  await page.fill("#m-senha1", "5555"); await page.fill("#m-senha2", "5555");
  await page.click("#form-master button");
  await page.fill("#novo-nome", "Claudeci"); await page.click("#form-novo button");
  await page.click("#motoristas-voltar");
  // Motorista não entra sem a senha
  await page.click("#btn-rotas");
  await page.fill("#r-senha", "1111"); await page.click("#form-rotas button");
  await toast(page).filter({ hasText: "Senha master errada" }).waitFor();
  await page.fill("#r-senha", "5555"); await page.click("#form-rotas button");
  await page.locator(".lista-rotas .vazio").waitFor();
  // Nova rota
  await page.click("#r-nova");
  await page.selectOption("#e-motorista", "Claudeci");
  await page.fill("#e-caminhao", "pnx2a61");
  await page.locator("#e-placa-msg", { hasText: "Caminhão cadastrado" }).waitFor();
  await page.fill("#p-cliente", "Ana Costa"); await page.fill("#p-endereco", "Rua Tibúrcio Cavalcante, 1500 - Aldeota");
  await page.fill("#p-descricao", "Pedido 812"); await page.click("#form-parada button");
  await page.fill("#p-endereco", "Av. Santos Dumont, 3000"); await page.click("#form-parada button");
  await page.click(".colar summary");
  await page.fill("#p-lote", "Bruno Reis; Rua Silva Paulet, 200; 85988887777; Pedido 900\nAv. Beira Mar, 4000");
  await page.click("#p-lote-ok");
  await page.locator(".paradas > li").nth(3).waitFor();
  assert.equal(await page.locator(".paradas > li").count(), 4);
  // Leva a última para o topo
  for (let i = 3; i > 0; i--) await page.locator(`[data-sobe="${i}"]`).click();
  assert.match(await page.locator(".paradas > li").first().textContent(), /Beira Mar/);
  await page.locator("#painel-acao", { hasText: "Salvo" }).waitFor();

  // Calcular melhor rota (mapa simulado): um endereço não existe → aviso; corrigido → ordem nova, km e horários
  await mapaFalso(ctx);
  await page.locator(".paradas details").nth(2).click();
  await page.locator(".paradas details").nth(2).locator("[data-campo=endereco]").fill("Rua Inventada, 1");
  await page.click("#e-otimizar");
  await page.locator(".aviso-parada").waitFor();
  await page.locator(".paradas details").nth(2).locator("[data-campo=endereco]").fill("Av. Santos Dumont, 3000");
  await page.click("#e-otimizar");
  await page.locator("#e-resultado").waitFor();
  assert.match(await page.locator("#e-resultado").innerText(), /5,0 km[\s\S]*Economizou 2,5 km/);
  const ordem = await page.locator(".paradas .nome").allInnerTexts();
  assert.match(ordem[0], /Bruno Reis[\s\S]*chega ~08:06/);
  assert.match(ordem[3], /Beira Mar/);
  // Mudar o horário de saída refaz os horários sem calcular de novo
  await page.fill("#e-saida", "09:00"); await page.locator("#e-saida").dispatchEvent("change");
  assert.match(await page.locator(".paradas .nome").first().innerText(), /chega ~09:06/);
  // Mudar a ordem na mão desfaz o cálculo
  await page.locator('[data-desce="0"]').click();
  assert.equal(await page.locator("#e-resultado").count(), 0);
  await page.click("#e-otimizar");
  await page.locator("#e-resultado").waitFor();

  await page.click("#painel-voltar");
  await page.locator(".lista-rotas button", { hasText: "Claudeci" }).waitFor();
  assert.match(await page.locator(".lista-rotas button").textContent(), /PNX2A61[\s\S]*4 entregas[\s\S]*5,0 km/);
  // Recarregou: pede a senha de novo, e a rota continua salva
  await page.reload();
  await page.locator("#form-rotas").waitFor();
  await page.fill("#r-senha", "5555"); await page.click("#form-rotas button");
  await page.locator(".lista-rotas button", { hasText: "Claudeci" }).waitFor();
  // A vistoria do motorista continua funcionando
  await page.goto(base + "#entrar");
  await page.click("#lista-nomes button[data-nome='Claudeci']");
  await page.locator("#inicio-nome", { hasText: "Claudeci" }).waitFor();
  assert.deepEqual(page.erros, []);
  await ctx.close();
});

test("com servidor: gestor cadastra, celular vincula com senha master, vistoria sem internet", async () => {
  const nuvem = new SupabaseFalso("https://teste.supabase.co");
  // ---- "Computador" do gestor: sem e-mail; a primeira senha digitada vira a senha master
  const pc = await novoCelular({ nuvem });
  const g = pc.page;
  await g.goto(base);
  await g.locator("#btn-gerenciar", { hasText: "Área do gestor" }).click();
  await g.locator("#form-gestor button", { hasText: "Criar senha e entrar" }).waitFor();
  await g.fill("#g-senha", "9876"); await g.fill("#g-senha2", "9876");
  await g.click("#form-gestor button");
  await g.locator(".menu-gestor").waitFor();
  assert.ok(!(await g.locator(".rascunho", { hasText: "Crie a senha master" }).count()), "senha master já criada no primeiro acesso");
  // Saiu e voltou: senha errada não entra, senha certa entra
  await g.click("#g-sair");
  await g.locator("#form-gestor button", { hasText: "Entrar como gestor" }).waitFor();
  await g.fill("#g-senha", "1111"); await g.click("#form-gestor button");
  await toast(g).filter({ hasText: "Senha master errada" }).waitFor();
  await g.fill("#g-senha", "9876"); await g.click("#form-gestor button");
  await g.locator(".menu-gestor").waitFor();
  await g.click("[data-ir='/gestor/motoristas']");
  for (const nome of ["João Silva", "Maria Souza"]) {
    await g.fill("#novo-nome", nome); await g.fill("#novo-tel", "85 99999-0000");
    await g.click("#form-novo button");
    await g.locator(".lista-cadastro .nome", { hasText: nome }).waitFor();
  }
  await g.fill("#novo-nome", "joao  silva"); await g.click("#form-novo button");
  await toast(g).filter({ hasText: "já está cadastrado" }).waitFor();
  await g.click("#painel-voltar");
  await g.click("[data-ir='/gestor/caminhoes']");
  await g.fill("#cam-placa", "qwe1r23"); await g.fill("#cam-modelo", "Ford Cargo 816");
  await g.click("#form-cam button");
  await g.locator(".lista-cadastro .mini-placa", { hasText: "QWE1R23" }).waitFor();

  // ---- Celular novo do João: vê os nomes, mas só entra com a senha master
  const cel = await novoCelular({ nuvem });
  const c = cel.page;
  await c.goto(base);
  await c.locator("#lista-nomes button[data-nome='João Silva']").click();
  await c.locator("#form-vincular").waitFor();
  await c.fill("#v-senha", "0000"); await c.click("#form-vincular button");
  await toast(c).filter({ hasText: "Senha master errada" }).waitFor();
  await c.fill("#v-senha", "9876"); await c.click("#form-vincular button");
  await c.locator("#inicio-nome", { hasText: "João Silva" }).waitFor();

  // Volta para a lista: o João entra direto, sem senha; a Maria precisaria da senha
  await c.click("#btn-sair");
  await c.locator("#lista-nomes .vinculado").waitFor();
  await c.click("#lista-nomes button[data-nome='Maria Souza']");
  await c.locator("#form-vincular").waitFor();
  await c.click("#painel-voltar");
  await c.click("#lista-nomes button[data-nome='João Silva']");
  await c.locator("#inicio-nome", { hasText: "João Silva" }).waitFor();

  // Gestor cadastra mais um no computador → aparece no celular
  await g.click("#painel-voltar");
  await g.click("[data-ir='/gestor/motoristas']");
  await g.fill("#novo-nome", "Pedro Alves"); await g.click("#form-novo button");
  await g.locator(".lista-cadastro .nome", { hasText: "Pedro Alves" }).waitFor();
  await c.click("#btn-sair");
  await c.locator("#lista-nomes button[data-nome='Pedro Alves']").waitFor();
  await c.click("#lista-nomes button[data-nome='João Silva']");

  // Sem internet: a vistoria continua (placa do servidor reconhecida)
  await cel.ctx.setOffline(true);
  await c.evaluate(() => window.dispatchEvent(new Event("offline")));
  await fazerVistoria(c, "QWE1R23");
  await cel.ctx.setOffline(false);

  // Gestor desvincula os celulares do João → na próxima abertura ele precisa da senha de novo
  await g.click("#painel-voltar");
  await g.click("[data-ir='/gestor/motoristas']");
  await g.locator(".lista-cadastro summary", { hasText: "João Silva" }).click();
  await g.locator("[data-desvincular]").click();
  await g.click("#pergunta-sim");
  await toast(g).filter({ hasText: "1 celular(es) desvinculado(s)" }).waitFor();
  await c.reload();
  await c.locator("#tela-login").waitFor({ state: "visible" });
  await c.click("#lista-nomes button[data-nome='João Silva']");
  await c.locator("#form-vincular").waitFor();

  // Nenhum arquivo do app contém chave secreta (service_role do Supabase ou chave nova "sb_secret_")
  for (const f of fs.readdirSync(path.join(APP, "js"))) {
    const t = fs.readFileSync(path.join(APP, "js", f), "utf8");
    assert.doesNotMatch(t, /sb_secret_[A-Za-z0-9]/, f + " sem chave secreta");
    for (const jwt of t.match(/eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+/g) || [])
      assert.notEqual(JSON.parse(Buffer.from(jwt.split(".")[1], "base64url")).role, "service_role", f + " sem service_role");
  }
  assert.deepEqual(pc.page.erros, []);
  assert.deepEqual(c.erros, []);
  await pc.ctx.close(); await cel.ctx.close();
});
