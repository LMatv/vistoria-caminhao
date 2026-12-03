/* Aba "Rotas" — só o gerente. Aqui ele monta a rota de cada motorista: dia, motorista, caminhão e as entregas.
   Acesso: senha master (sem servidor) ou login de gestor (com servidor).
   Por enquanto as rotas ficam salvas NESTE aparelho (IndexedDB, Banco.salvarRota). Quando o servidor for ligado,
   elas sobem e chegam ao celular do motorista; com o Google Maps ligado, o botão "Calcular melhor rota" acorda. */
const Rotas = (() => {
  const MAX_PARADAS = 25;          // limite do Google (computeRoutes) por rota
  let liberado = false;            // senha master conferida (vale enquanto estiver nas telas de rotas)
  let R = null;                    // rota aberta no editor
  let salvarTimer;

  const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: TZ }); // "AAAA-MM-DD"
  const somarDias = (d, n) => { const x = new Date(d + "T12:00:00"); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const dataBonita = d => {
    const x = new Date(d + "T12:00:00");
    const rel = d === hoje() ? "Hoje" : d === somarDias(hoje(), 1) ? "Amanhã" : d === somarDias(hoje(), -1) ? "Ontem" : "";
    const txt = x.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
    return rel ? `${rel} · ${txt}` : txt[0].toUpperCase() + txt.slice(1);
  };
  const novoId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const linkMapa = e => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(e + ", Fortaleza - CE");
  const STATUS = { planejada: "Planejada", otimizada: "Otimizada", enviada: "Enviada", em_andamento: "Em andamento", concluida: "Concluída" };

  function painel(titulo, sub, voltar) {
    mostrarTela("tela-painel");
    $("#painel-titulo").textContent = titulo;
    $("#painel-sub").textContent = sub;
    $("#painel-voltar").onclick = () => ir(voltar);
    $("#painel-acao").innerHTML = "";
    return $("#painel-corpo");
  }

  /* ---------- Quem entra: só o gerente ---------- */
  async function exigirGerente(destino) {
    if (Nuvem.ativa) {
      if (await Nuvem.gestorLogado().catch(() => false)) return true;
      sessionStorage.setItem("vc.depoisLogin", destino);
      ir("/gestor", true);
      return false;
    }
    if (liberado) return true;
    const corpo = painel("Rotas", "Só o gerente", usuario() ? "/inicio" : "/entrar");
    if (!masterSalvo()) {
      corpo.innerHTML = `<div class="cartao"><p class="aviso-master">Para proteger a aba Rotas, primeiro crie a <b>senha master</b> em “Gerenciar motoristas”.</p>
        <button class="btn-grande" id="r-criar">Criar senha master</button></div>`;
      $("#r-criar").onclick = () => ir("/motoristas");
      return false;
    }
    corpo.innerHTML = `<form class="cartao" id="form-rotas" autocomplete="off">
        <div class="vincular-icone" aria-hidden="true">🗺️🔒</div>
        <p class="aviso-master">A aba <b>Rotas</b> é só do gerente. Digite a senha master.</p>
        <div class="campo"><label for="r-senha">Senha master</label><input id="r-senha" type="password" inputmode="numeric" required autocomplete="current-password"></div>
        <button class="btn-grande" type="submit">Entrar em Rotas</button>
      </form>`;
    $("#form-rotas").onsubmit = e => {
      e.preventDefault();
      if (!conferirMaster($("#r-senha").value)) { $("#r-senha").value = ""; return toast("Senha master errada."); }
      liberado = true; rotear();
    };
    $("#r-senha").focus();
    return false;
  }
  // Saiu das telas de rotas: pede a senha de novo na próxima vez.
  function sair() { liberado = false; }

  /* ---------- Rotas do dia ---------- */
  async function lista(dia) {
    dia = /^\d{4}-\d{2}-\d{2}$/.test(dia || "") ? dia : hoje();
    if (!await exigirGerente("/rotas/" + dia)) return;
    const corpo = painel("Rotas", "Gerente", usuario() ? "/inicio" : "/entrar");
    const rotas = (await Banco.rotasDoDia(dia)).sort((a, b) => (a.motorista || "").localeCompare(b.motorista || "", "pt-BR"));
    const total = rotas.reduce((s, r) => s + r.paradas.length, 0);
    const repetidos = rotas.map(r => r.motorista).filter((m, i, l) => m && l.indexOf(m) !== i);
    corpo.innerHTML = `
      <div class="dia-nav">
        <button aria-label="Dia anterior" data-dia="${somarDias(dia, -1)}">‹</button>
        <label class="dia-atual"><b>${esc(dataBonita(dia))}</b><small>${rotas.length} rota${rotas.length === 1 ? "" : "s"} · ${total} entrega${total === 1 ? "" : "s"}</small>
          <input type="date" id="r-dia" value="${dia}" aria-label="Escolher o dia"></label>
        <button aria-label="Próximo dia" data-dia="${somarDias(dia, 1)}">›</button>
      </div>
      ${Nuvem.ativa ? "" : `<p class="aviso-local">📱 As rotas ficam salvas <b>neste aparelho</b>. Quando o servidor for ligado, elas sobem e chegam ao celular de cada motorista.</p>`}
      <button class="btn-grande" id="r-nova"><span>＋</span> Nova rota</button>
      ${repetidos.length ? `<p class="falta">Atenção: ${esc([...new Set(repetidos)].join(", "))} tem mais de uma rota neste dia.</p>` : ""}
      <ul class="lista-rotas">${rotas.length ? rotas.map(r => `<li><button data-rota="${r.id}">
          <span class="rota-topo"><b>${esc(r.motorista || "Sem motorista")}</b><span class="selo ${r.status === "planejada" ? "planejada" : "liberado"}">${STATUS[r.status] || r.status}</span></span>
          <span class="rota-info">${r.caminhao ? `<span class="mini-placa">${esc(r.caminhao)}</span>` : ""}<span>${r.paradas.length} entrega${r.paradas.length === 1 ? "" : "s"}${r.saida ? " · sai " + esc(r.saida) : ""}</span></span>
          ${r.paradas.length ? `<small>${r.paradas.slice(0, 3).map(p => esc(p.cliente || p.endereco)).join(" → ")}${r.paradas.length > 3 ? " → …" : ""}</small>` : ""}
        </button></li>`).join("") : `<li class="vazio">Nenhuma rota para este dia.<br>Toque em <b>Nova rota</b> para montar a primeira.</li>`}</ul>`;
    corpo.querySelectorAll("[data-dia]").forEach(b => b.onclick = () => ir("/rotas/" + b.dataset.dia, true));
    $("#r-dia").onchange = e => e.target.value && ir("/rotas/" + e.target.value, true);
    corpo.querySelectorAll("[data-rota]").forEach(b => b.onclick = () => ir("/rota/" + b.dataset.rota));
    $("#r-nova").onclick = async () => {
      const r = { id: novoId("r"), data: dia, motorista: "", caminhao: "", saida: "08:00", status: "planejada", paradas: [], criadaEm: Date.now(), sincronizada: false };
      await Banco.salvarRota(r);
      ir("/rota/" + r.id);
    };
  }

  /* ---------- Montar / editar uma rota ---------- */
  async function editor(id) {
    if (!await exigirGerente("/rota/" + id)) return;
    R = await Banco.rota(id);
    if (!R) return ir("/rotas", true);
    desenharEditor();
  }
  function salvar() {
    clearTimeout(salvarTimer);
    $("#painel-acao").innerHTML = `<span class="salvo">Salvando…</span>`;
    salvarTimer = setTimeout(async () => {
      R.alteradaEm = Date.now(); R.sincronizada = false;
      await Banco.salvarRota(R);
      if ($("#painel-acao")) $("#painel-acao").innerHTML = `<span class="salvo">Salvo ✓</span>`;
    }, 250);
  }
  // Ao sair do editor: rota vazia (sem motorista e sem entregas) é descartada.
  async function fecharEditor(destino) {
    clearTimeout(salvarTimer);
    if (R && !R.motorista && !R.paradas.length) await Banco.apagarRota(R.id);
    else if (R) await Banco.salvarRota(R);
    const dia = R?.data; R = null;
    ir(destino || "/rotas/" + dia);
  }

  function desenharEditor() {
    const corpo = painel(R.motorista ? "Rota de " + R.motorista.split(" ")[0] : "Nova rota", dataBonita(R.data), "/rotas/" + R.data);
    $("#painel-voltar").onclick = () => fecharEditor();
    $("#painel-acao").innerHTML = `<span class="salvo">Salvo ✓</span>`;
    const nomes = motoristas();
    const placas = FROTA.map(f => f.placa);
    const n = R.paradas.length;
    corpo.innerHTML = `
      <section class="cartao">
        <div class="grade-2">
          <div class="campo"><label for="e-data">Dia</label><input id="e-data" type="date" value="${R.data}" required></div>
          <div class="campo"><label for="e-saida">Saída da loja</label><input id="e-saida" type="time" value="${esc(R.saida || "08:00")}"></div>
        </div>
        <div class="campo"><label for="e-motorista">Motorista</label>
          <select id="e-motorista"><option value="">Escolha o motorista…</option>${nomes.map(m => `<option ${m === R.motorista ? "selected" : ""}>${esc(m)}</option>`).join("")}${R.motorista && !nomes.includes(R.motorista) ? `<option selected>${esc(R.motorista)}</option>` : ""}</select>
          ${nomes.length ? "" : `<small class="erro">Nenhum motorista cadastrado. Cadastre em “Gerenciar motoristas”.</small>`}</div>
        <div class="campo"><label for="e-caminhao">Caminhão (placa)</label>
          <input id="e-caminhao" class="placa-in" list="e-placas" maxlength="8" value="${esc(R.caminhao || "")}" placeholder="AAA0A00" autocomplete="off">
          <datalist id="e-placas">${placas.map(p => `<option value="${esc(p)}">`).join("")}</datalist>
          <small id="e-placa-msg">${placas.length ? "Toque para escolher ou digite" : "Digite a placa"}</small></div>
      </section>

      <h2 class="titulo-secao">Entregas (${n})</h2>
      ${n > MAX_PARADAS ? `<p class="falta">Esta rota tem ${n} entregas. O cálculo da melhor rota aceita até ${MAX_PARADAS}: divida em duas rotas ou use a otimização avançada (V2).</p>` : ""}
      <ol class="paradas">${n ? R.paradas.map((p, i) => `<li><details data-i="${i}">
          <summary><span class="num-parada">${i + 1}</span>
            <span class="nome">${esc(p.cliente || "Cliente sem nome")}<small>${esc(p.endereco)}${p.descricao ? " · " + esc(p.descricao) : ""}</small></span>
            <span class="mover"><button type="button" data-sobe="${i}" aria-label="Subir" ${i === 0 ? "disabled" : ""}>▲</button><button type="button" data-desce="${i}" aria-label="Descer" ${i === n - 1 ? "disabled" : ""}>▼</button></span>
          </summary>
          <div class="editar">
            <div class="campo"><label>Cliente</label><input data-campo="cliente" value="${esc(p.cliente || "")}" autocapitalize="words"></div>
            <div class="campo"><label>Endereço</label><input data-campo="endereco" value="${esc(p.endereco)}" required></div>
            <div class="grade-2">
              <div class="campo"><label>Telefone</label><input data-campo="telefone" type="tel" inputmode="tel" value="${esc(p.telefone || "")}"></div>
              <div class="campo"><label>Tempo no cliente (min)</label><input data-campo="tempoMin" type="number" inputmode="numeric" min="1" max="240" value="${p.tempoMin || 10}"></div>
            </div>
            <div class="campo"><label>Pedido / o que entregar</label><input data-campo="descricao" value="${esc(p.descricao || "")}"></div>
            <div class="acoes-linha"><a class="secundario" href="${linkMapa(p.endereco)}" target="_blank" rel="noopener">📍 Ver no mapa</a><button type="button" class="excluir" data-remove="${i}">Remover</button></div>
          </div></details></li>`).join("") : `<li class="vazio">Nenhuma entrega ainda. Adicione abaixo.</li>`}</ol>

      <form class="cartao" id="form-parada" autocomplete="off">
        <h3 class="sub-cartao">Adicionar entrega</h3>
        <div class="campo"><label for="p-cliente">Cliente</label><input id="p-cliente" placeholder="Nome do cliente" autocapitalize="words"></div>
        <div class="campo"><label for="p-endereco">Endereço</label><input id="p-endereco" placeholder="Rua, número, bairro" required></div>
        <div class="grade-2">
          <div class="campo"><label for="p-telefone">Telefone</label><input id="p-telefone" type="tel" inputmode="tel" placeholder="(85) 9xxxx-xxxx"></div>
          <div class="campo"><label for="p-tempo">Tempo no cliente</label><input id="p-tempo" type="number" inputmode="numeric" min="1" max="240" value="10"><small>minutos</small></div>
        </div>
        <div class="campo"><label for="p-descricao">Pedido / o que entregar</label><input id="p-descricao" placeholder="Ex.: Pedido 1234 · 2 cortinas"></div>
        <button class="btn-grande" type="submit">＋ Adicionar entrega</button>
      </form>

      <details class="cartao colar">
        <summary><b>Colar vários endereços de uma vez</b><small>Um por linha. Opcional: Cliente; Endereço; Telefone; Pedido</small></summary>
        <textarea id="p-lote" rows="6" placeholder="Maria Lima; Rua Tibúrcio Cavalcante, 1500 - Aldeota; 85999990000; Pedido 812&#10;Av. Santos Dumont, 3000 - Aldeota"></textarea>
        <button class="btn-grande escuro" id="p-lote-ok" type="button">Adicionar todos</button>
      </details>

      <section class="cartao otimizar">
        <button class="btn-grande" id="e-otimizar" disabled>⚡ Calcular melhor rota</button>
        <p class="ajuda">Com o Google Maps ligado, este botão coloca as entregas na <b>ordem mais rápida com trânsito</b> e mostra o km, o tempo total e o horário de chegada em cada cliente. Até lá, ordene com ▲ ▼.</p>
      </section>

      <button class="btn-excluir" id="e-excluir" type="button">Excluir esta rota</button>`;
    ligarEditor();
  }

  function ligarEditor() {
    const corpo = $("#painel-corpo");
    $("#e-data").onchange = e => { if (e.target.value) { R.data = e.target.value; salvar(); $("#painel-sub").textContent = dataBonita(R.data); } };
    $("#e-saida").onchange = e => { R.saida = e.target.value; salvar(); };
    $("#e-motorista").onchange = e => { R.motorista = e.target.value; salvar(); $("#painel-titulo").textContent = R.motorista ? "Rota de " + R.motorista.split(" ")[0] : "Nova rota"; };
    const placa = $("#e-caminhao");
    placa.oninput = () => {
      placa.value = placa.value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
      const ok = placaValida(placa.value), m = $("#e-placa-msg");
      m.className = ok || placa.value.length < 7 ? "" : "erro";
      m.textContent = ok ? (naFrota(placa.value) ? "Caminhão cadastrado" : "Placa fora do cadastro") : placa.value.length >= 7 ? "Formato inválido (AAA0A00)" : "Toque para escolher ou digite";
      R.caminhao = ok ? placaLimpa(placa.value) : ""; salvar();
    };

    // Editar uma entrega (salva enquanto digita)
    corpo.querySelectorAll(".paradas [data-campo]").forEach(inp => inp.oninput = () => {
      const i = +inp.closest("details").dataset.i, c = inp.dataset.campo;
      R.paradas[i][c] = c === "tempoMin" ? Math.max(1, +inp.value || 10) : inp.value;
      if (c === "cliente" || c === "endereco" || c === "descricao") {
        const p = R.paradas[i], s = inp.closest("details").querySelector("summary .nome");
        s.innerHTML = `${esc(p.cliente || "Cliente sem nome")}<small>${esc(p.endereco)}${p.descricao ? " · " + esc(p.descricao) : ""}</small>`;
      }
      salvar();
    });
    const mover = (i, d) => { const p = R.paradas; [p[i], p[i + d]] = [p[i + d], p[i]]; salvar(); desenharEditor(); };
    corpo.querySelectorAll("[data-sobe]").forEach(b => b.onclick = e => { e.preventDefault(); mover(+b.dataset.sobe, -1); });
    corpo.querySelectorAll("[data-desce]").forEach(b => b.onclick = e => { e.preventDefault(); mover(+b.dataset.desce, 1); });
    corpo.querySelectorAll("[data-remove]").forEach(b => b.onclick = async () => {
      const p = R.paradas[+b.dataset.remove];
      if (!await perguntar(`Remover a entrega de ${p.cliente || p.endereco}?`, "Remover")) return;
      R.paradas.splice(+b.dataset.remove, 1); salvar(); desenharEditor();
    });

    $("#form-parada").onsubmit = e => {
      e.preventDefault();
      const endereco = $("#p-endereco").value.trim();
      if (endereco.length < 5) return toast("Digite o endereço completo.");
      R.paradas.push({ id: novoId("p"), cliente: $("#p-cliente").value.trim(), endereco, telefone: $("#p-telefone").value.trim(),
        descricao: $("#p-descricao").value.trim(), tempoMin: Math.max(1, +$("#p-tempo").value || 10) });
      salvar(); desenharEditor();
      toast(`Entrega ${R.paradas.length} adicionada.`);
      $("#p-cliente").focus();
    };
    $("#p-lote-ok").onclick = () => {
      const linhas = $("#p-lote").value.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (!linhas.length) return toast("Cole pelo menos um endereço.");
      linhas.forEach(l => {
        const partes = l.split(";").map(x => x.trim());
        const [cliente, endereco, telefone, descricao] = partes.length > 1 ? partes : ["", partes[0]];
        R.paradas.push({ id: novoId("p"), cliente: cliente || "", endereco: endereco || cliente, telefone: telefone || "", descricao: descricao || "", tempoMin: 10 });
      });
      salvar(); desenharEditor();
      toast(`${linhas.length} entrega(s) adicionada(s).`);
    };
    $("#e-excluir").onclick = async () => {
      if (!await perguntar("Excluir esta rota? Não dá para desfazer.", "Excluir")) return;
      const dia = R.data; await Banco.apagarRota(R.id); R = null; toast("Rota excluída."); ir("/rotas/" + dia, true);
    };
  }

  return { lista, editor, sair };
})();
