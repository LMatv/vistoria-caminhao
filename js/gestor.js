/* Área do gestor (com servidor): entrar com a senha master, motoristas, caminhões e troca da senha master.
   Funciona no celular e no computador. Usa a tela genérica "tela-painel" do index.html.            */
const Gestor = (() => {
  function painel(titulo, sub, voltar) {
    mostrarTela("tela-painel");
    $("#painel-titulo").textContent = titulo;
    $("#painel-sub").textContent = sub;
    $("#painel-voltar").onclick = () => ir(voltar);
    $("#painel-acao").innerHTML = "";
    return $("#painel-corpo");
  }
  const carregando = corpo => { corpo.innerHTML = `<p class="vazio">Carregando…</p>`; };
  async function tentar(fn, corpo) {
    try { return await fn(); }
    catch (e) {
      console.error(e);
      if (corpo) corpo.innerHTML = `<div class="vazio">${esc(Nuvem.mensagem(e))}<br><button class="btn-grande claro" style="margin-top:12px" onclick="rotear()">Tentar de novo</button></div>`;
      else toast(Nuvem.mensagem(e));
      return undefined;
    }
  }
  // Só entra quem é gestor; senão mostra o login.
  async function exigir() {
    if (await tentar(() => Nuvem.gestorLogado())) return true;
    ir("/gestor", true);
    return false;
  }
  const telefoneBonito = t => { const d = String(t || "").replace(/\D/g, ""); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : t || ""; };

  /* ---------- Entrar / menu ---------- */
  async function inicio() {
    const corpo = painel("Área do gestor", "Vistoria Amazonas", usuario() ? "/inicio" : "/entrar");
    carregando(corpo);
    const logado = await tentar(() => Nuvem.gestorLogado(), corpo);
    if (logado === undefined) return;
    if (!logado) {
      // Só a senha master (a mesma que vincula os celulares). Sem senha master ainda: a primeira digitada vira a senha.
      const existe = await tentar(() => Nuvem.temSenhaMasterAntesDeEntrar(), corpo);
      if (existe === undefined) return;
      const rotulo = existe ? "Entrar como gestor" : "Criar senha e entrar";
      corpo.innerHTML = `<form class="cartao" id="form-gestor" autocomplete="off">
        <div class="vincular-icone" aria-hidden="true">🔒</div>
        <p class="aviso-master">${existe
          ? "Digite a <b>senha master</b> para entrar na Área do gestor."
          : "Primeira vez: crie a <b>senha master</b>. Ela abre a Área do gestor e vincula o celular de cada motorista."} O motorista não precisa disso: ele só toca no próprio nome.</p>
        <div class="campo"><label for="g-senha">Senha master</label><input id="g-senha" type="password" inputmode="numeric" minlength="4" required autocomplete="off"></div>
        ${existe ? "" : `<div class="campo"><label for="g-senha2">Repita a senha</label><input id="g-senha2" type="password" inputmode="numeric" minlength="4" required autocomplete="off"><small>Pelo menos 4 caracteres.</small></div>`}
        <button class="btn-grande" type="submit">${rotulo}</button>
      </form>`;
      $("#form-gestor").onsubmit = async e => {
        e.preventDefault();
        const s = $("#g-senha").value;
        if (s.length < 4) return toast("A senha precisa ter pelo menos 4 caracteres.");
        if (!existe && s !== $("#g-senha2").value) return toast("As duas senhas não são iguais. Digite de novo.");
        const b = e.submitter || $("#form-gestor button"); b.disabled = true; b.textContent = "Entrando…";
        try {
          if (!await Nuvem.entrarGestor(s)) {
            toast("Senha master errada."); $("#g-senha").value = ""; $("#g-senha").focus();
            b.disabled = false; b.textContent = rotulo; return;
          }
          toast(existe ? "Bem-vindo!" : "Senha master criada. Bem-vindo!");
          const depois = sessionStorage.getItem("vc.depoisLogin"); sessionStorage.removeItem("vc.depoisLogin");
          depois ? ir(depois, true) : inicio();
        }
        catch (err) { toast(Nuvem.mensagem(err)); b.disabled = false; b.textContent = rotulo; }
      };
      return $("#g-senha").focus();
    }
    const [ms, cs, temSenha] = await Promise.all([
      tentar(() => Nuvem.adm.motoristas()), tentar(() => Nuvem.adm.caminhoes()),
      tentar(() => Nuvem.adm.temSenhaMaster()),
    ]);
    const ativos = l => (l || []).filter(x => x.ativo).length;
    corpo.innerHTML = `
      ${temSenha === false ? `<div class="rascunho"><b>Crie a senha master</b><p>Ela é usada uma única vez em cada celular novo, para vincular o aparelho ao motorista.</p><div class="acoes"><button class="continuar" data-ir="/gestor/senha">Criar agora</button></div></div>` : ""}
      <nav class="menu-gestor">
        <button data-ir="/rotas"><span class="ic" aria-hidden="true">🗺️</span><span>Rotas<small>Montar as rotas dos motoristas</small></span><span class="seta">›</span></button>
        <button data-ir="/gestor/motoristas"><span class="ic" aria-hidden="true">👷</span><span>Motoristas<small>${ativos(ms)} ativos</small></span><span class="seta">›</span></button>
        <button data-ir="/gestor/caminhoes"><span class="ic" aria-hidden="true">🚚</span><span>Caminhões<small>${ativos(cs)} ativos</small></span><span class="seta">›</span></button>
        <button data-ir="/gestor/senha"><span class="ic" aria-hidden="true">🔑</span><span>Senha master<small>${temSenha ? "Criada · trocar" : "Ainda não criada"}</small></span><span class="seta">›</span></button>
      </nav>
      <p class="rodape-gestor">Você está na <b>Área do gestor</b> · <button class="link-sair" id="g-sair">Sair</button></p>`;
    corpo.querySelectorAll("[data-ir]").forEach(b => b.onclick = () => ir(b.dataset.ir));
    $("#g-sair").onclick = async () => { await Nuvem.sairGestor(); toast("Você saiu da área do gestor."); inicio(); };
  }

  /* ---------- Motoristas ---------- */
  async function motoristas() {
    if (!await exigir()) return;
    const corpo = painel("Motoristas", "Gestor", "/gestor");
    carregando(corpo);
    const dados = await tentar(() => Promise.all([Nuvem.adm.motoristas(), Nuvem.adm.celulares()]), corpo);
    if (!dados) return;
    const [lista, cels] = dados;
    const celDe = Object.fromEntries((cels || []).map(c => [c.motorista_id, c]));
    // Nomes que já estavam cadastrados só neste celular (versão antiga do app) e ainda não estão no servidor.
    const locais = JSON.parse(localStorage.getItem("vc.motoristas") || "[]")
      .filter(n => !lista.some(m => chaveNome(m.nome) === chaveNome(n)));
    const item = m => {
      const c = celDe[m.id];
      return `<li class="${m.ativo ? "" : "inativo"}"><details>
        <summary><span class="inicial" aria-hidden="true">${esc(m.nome.trim()[0].toUpperCase())}</span>
          <span class="nome">${esc(m.nome)}<small>${m.ativo ? (c ? `📱 ${c.celulares} celular${c.celulares > 1 ? "es" : ""} vinculado${c.celulares > 1 ? "s" : ""}` : "Nenhum celular vinculado ainda") : "Desativado"}${m.telefone ? " · " + esc(telefoneBonito(m.telefone)) : ""}</small></span></summary>
        <form class="editar" data-id="${m.id}">
          <div class="campo"><label>Nome</label><input name="nome" value="${esc(m.nome)}" required minlength="3" autocapitalize="words"></div>
          <div class="campo"><label>Telefone (WhatsApp)</label><input name="telefone" type="tel" inputmode="tel" value="${esc(m.telefone || "")}" placeholder="(85) 9xxxx-xxxx"></div>
          <button class="btn-grande" type="submit">Salvar</button>
          <div class="acoes-linha">
            ${c ? `<button type="button" class="secundario" data-desvincular="${m.id}">Desvincular celulares</button>` : ""}
            <button type="button" class="${m.ativo ? "excluir" : "secundario"}" data-ativo="${m.id}" data-valor="${!m.ativo}">${m.ativo ? "Desativar" : "Reativar"}</button>
          </div>
        </form></details></li>`;
    };
    corpo.innerHTML = `
      ${locais.length ? `<div class="rascunho"><b>Nomes guardados neste celular</b><p>${locais.map(esc).join(", ")}</p><div class="acoes"><button class="continuar" id="g-importar">Importar ${locais.length} para o servidor</button></div></div>` : ""}
      <form class="cartao" id="form-novo" autocomplete="off">
        <div class="campo"><label for="novo-nome">Adicionar motorista</label><input id="novo-nome" placeholder="Nome e sobrenome" autocapitalize="words" required minlength="3"></div>
        <div class="campo"><label for="novo-tel">Telefone (opcional)</label><input id="novo-tel" type="tel" inputmode="tel" placeholder="(85) 9xxxx-xxxx"></div>
        <button class="btn-grande" type="submit">Adicionar</button>
      </form>
      <h2 class="titulo-secao">Cadastrados (${lista.filter(m => m.ativo).length})</h2>
      <ul class="lista-cadastro">${lista.length ? lista.sort((a, b) => (b.ativo - a.ativo) || a.nome.localeCompare(b.nome, "pt-BR")).map(item).join("") : `<li class="vazio">Nenhum motorista ainda.</li>`}</ul>
      <p class="ajuda">Para o motorista entrar num celular novo: ele toca no nome e você digita a senha master uma vez. Celular perdido? Abra o motorista e toque em <b>Desvincular celulares</b>.</p>`;

    $("#form-novo").onsubmit = async e => {
      e.preventDefault();
      const nome = $("#novo-nome").value.trim().replace(/\s+/g, " ");
      if (nome.length < 3) return toast("Digite o nome (pelo menos 3 letras).");
      if (lista.some(m => chaveNome(m.nome) === chaveNome(nome))) return toast(`${nome} já está cadastrado.`);
      if (await tentar(() => Nuvem.adm.novoMotorista(nome, $("#novo-tel").value.replace(/\D/g, ""))) === undefined) return;
      toast(`${nome} adicionado. Já aparece em todos os celulares.`); motoristas();
    };
    if (locais.length) $("#g-importar").onclick = async () => {
      if (await tentar(() => Nuvem.adm.importarMotoristas(locais)) === undefined) return;
      toast(`${locais.length} nome(s) importado(s).`); motoristas();
    };
    corpo.querySelectorAll("form.editar").forEach(f => f.onsubmit = async e => {
      e.preventDefault();
      const nome = f.nome.value.trim().replace(/\s+/g, " ");
      if (nome.length < 3) return toast("Digite o nome (pelo menos 3 letras).");
      if (await tentar(() => Nuvem.adm.salvarMotorista(f.dataset.id, { nome, telefone: f.telefone.value.replace(/\D/g, "") || null })) === undefined) return;
      toast("Salvo."); motoristas();
    });
    corpo.querySelectorAll("[data-ativo]").forEach(b => b.onclick = async () => {
      const m = lista.find(x => x.id === b.dataset.ativo), ligar = b.dataset.valor === "true";
      if (!ligar && !await perguntar(`Desativar ${m.nome}? Ele some da lista de nomes e perde o acesso às rotas. As vistorias e rotas antigas continuam guardadas.`, "Desativar")) return;
      if (await tentar(() => Nuvem.adm.salvarMotorista(m.id, { ativo: ligar })) === undefined) return;
      toast(ligar ? `${m.nome} reativado.` : `${m.nome} desativado.`); motoristas();
    });
    corpo.querySelectorAll("[data-desvincular]").forEach(b => b.onclick = async () => {
      const m = lista.find(x => x.id === b.dataset.desvincular);
      if (!await perguntar(`Desvincular os celulares de ${m.nome}? Na próxima vez, ele vai precisar da senha master para entrar.`, "Desvincular")) return;
      const n = await tentar(() => Nuvem.adm.desvincular(m.id));
      if (n === undefined) return;
      toast(`${n} celular(es) desvinculado(s).`); motoristas();
    });
  }

  /* ---------- Caminhões ---------- */
  async function caminhoes() {
    if (!await exigir()) return;
    const corpo = painel("Caminhões", "Gestor", "/gestor");
    carregando(corpo);
    const lista = await tentar(() => Nuvem.adm.caminhoes(), corpo);
    if (!lista) return;
    const item = c => `<li class="${c.ativo ? "" : "inativo"}"><details>
        <summary><span class="mini-placa">${esc(c.placa)}</span><span class="nome">${esc(c.apelido || c.modelo || "Sem modelo")}<small>${c.ativo ? esc(c.apelido ? c.modelo || "" : "Ativo") : "Desativado"}</small></span></summary>
        <form class="editar" data-id="${c.id}">
          <div class="campo"><label>Modelo</label><input name="modelo" list="g-modelos" value="${esc(c.modelo || "")}"></div>
          <div class="campo"><label>Apelido (opcional)</label><input name="apelido" value="${esc(c.apelido || "")}" placeholder="Ex.: Caminhão azul"></div>
          <button class="btn-grande" type="submit">Salvar</button>
          <div class="acoes-linha"><button type="button" class="${c.ativo ? "excluir" : "secundario"}" data-ativo="${c.id}" data-valor="${!c.ativo}">${c.ativo ? "Desativar" : "Reativar"}</button></div>
        </form></details></li>`;
    corpo.innerHTML = `
      <form class="cartao" id="form-cam" autocomplete="off">
        <div class="campo"><label for="cam-placa">Placa</label><input id="cam-placa" class="placa-in" maxlength="8" required placeholder="AAA0A00"><small id="cam-msg">Placa Mercosul ou antiga</small></div>
        <div class="campo"><label for="cam-modelo">Modelo</label><input id="cam-modelo" list="g-modelos" required></div>
        <div class="campo"><label for="cam-apelido">Apelido (opcional)</label><input id="cam-apelido" placeholder="Ex.: Caminhão azul"></div>
        <button class="btn-grande" type="submit">Adicionar caminhão</button>
      </form>
      <datalist id="g-modelos">${MODELOS.map(m => `<option value="${esc(m)}">`).join("")}</datalist>
      <h2 class="titulo-secao">Frota (${lista.filter(c => c.ativo).length})</h2>
      <ul class="lista-cadastro">${lista.length ? lista.sort((a, b) => b.ativo - a.ativo).map(item).join("") : `<li class="vazio">Nenhum caminhão ainda.</li>`}</ul>`;

    const placa = $("#cam-placa");
    placa.oninput = () => {
      placa.value = placa.value.toUpperCase().replace(/[^A-Z0-9-]/g, "");
      const okp = placaValida(placa.value), m = $("#cam-msg");
      placa.setAttribute("aria-invalid", String(!okp && placa.value.length >= 7));
      m.className = okp || placa.value.length < 7 ? "" : "erro";
      m.textContent = okp ? "Placa válida" : placa.value.length >= 7 ? "Formato inválido (AAA0A00)" : "Placa Mercosul ou antiga";
    };
    $("#form-cam").onsubmit = async e => {
      e.preventDefault();
      if (!placaValida(placa.value)) return toast("Placa inválida. Use o formato AAA0A00.");
      const p = placaLimpa(placa.value);
      if (lista.some(c => c.placa === p)) return toast(`${p} já está cadastrado.`);
      const novo = { placa: p, modelo: $("#cam-modelo").value.trim(), apelido: $("#cam-apelido").value.trim() || null };
      if (await tentar(() => Nuvem.adm.novoCaminhao(novo)) === undefined) return;
      toast(`${p} adicionado.`); caminhoes();
    };
    corpo.querySelectorAll("form.editar").forEach(f => f.onsubmit = async e => {
      e.preventDefault();
      if (await tentar(() => Nuvem.adm.salvarCaminhao(f.dataset.id, { modelo: f.modelo.value.trim(), apelido: f.apelido.value.trim() || null })) === undefined) return;
      toast("Salvo."); caminhoes();
    });
    corpo.querySelectorAll("[data-ativo]").forEach(b => b.onclick = async () => {
      const c = lista.find(x => x.id === b.dataset.ativo), ligar = b.dataset.valor === "true";
      if (!ligar && !await perguntar(`Desativar o caminhão ${c.placa}? Ele não aparece mais para novas rotas.`, "Desativar")) return;
      if (await tentar(() => Nuvem.adm.salvarCaminhao(c.id, { ativo: ligar })) === undefined) return;
      toast(ligar ? `${c.placa} reativado.` : `${c.placa} desativado.`); caminhoes();
    });
  }

  /* ---------- Senha master ---------- */
  async function senha() {
    if (!await exigir()) return;
    const corpo = painel("Senha master", "Gestor", "/gestor");
    carregando(corpo);
    const tem = await tentar(() => Nuvem.adm.temSenhaMaster(), corpo);
    if (tem === undefined) return;
    corpo.innerHTML = `<form class="cartao" id="form-master" autocomplete="off">
      <p class="aviso-master">${tem ? "Trocar a senha master. Os celulares já vinculados continuam funcionando." : "Crie a <b>senha master</b>."} Ela é pedida <b>uma única vez</b> em cada celular novo, para vincular o aparelho ao motorista. Assim ninguém entra com o nome de outro. Fica guardada no servidor só como “impressão digital” (não dá para ler de volta).</p>
      <div class="campo"><label for="m-senha1">Nova senha master</label><input id="m-senha1" type="password" inputmode="numeric" minlength="4" required autocomplete="new-password"></div>
      <div class="campo"><label for="m-senha2">Repita a senha</label><input id="m-senha2" type="password" inputmode="numeric" minlength="4" required autocomplete="new-password"><small>Pelo menos 4 caracteres.</small></div>
      <button class="btn-grande" type="submit">${tem ? "Trocar senha" : "Criar senha"}</button>
    </form>`;
    $("#form-master").onsubmit = async e => {
      e.preventDefault();
      const s1 = $("#m-senha1").value, s2 = $("#m-senha2").value;
      if (s1.length < 4) return toast("A senha precisa ter pelo menos 4 caracteres.");
      if (s1 !== s2) return toast("As duas senhas não são iguais. Digite de novo.");
      if (await tentar(() => Nuvem.adm.definirSenhaMaster(s1)) === undefined) return;
      toast(tem ? "Senha master trocada." : "Senha master criada."); ir("/gestor", true);
    };
    $("#m-senha1").focus();
  }

  return { inicio, motoristas, caminhoes, senha };
})();
