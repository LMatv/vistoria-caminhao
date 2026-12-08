/* Ligação com o servidor (Supabase).
   - Dois logins separados no mesmo aparelho, cada um guardado num lugar:
       "celular": sessão anônima que o gerente vincula a um motorista com a senha master (uma vez por celular);
       "gestor":  e-mail + senha do gerente. Entrar/sair como gestor não desfaz o vínculo do celular.
   - Tudo que o motorista precisa para entrar fica guardado no celular, para funcionar sem internet.
   - Sem config.js preenchido, Nuvem.ativa = false e o app funciona como antes (só no celular).          */
const Nuvem = (() => {
  const cfg = typeof CONFIG !== "undefined" ? CONFIG : {};
  const ativa = !!(cfg.supabaseUrl && cfg.supabaseAnon && window.supabase);
  const L = {
    motoristas: "vc.nuvem.motoristas", // [{id, nome}] — lista para "Toque no seu nome"
    caminhoes: "vc.nuvem.caminhoes",   // [{placa, modelo}] — placas para a vistoria
    vinculo: "vc.vinculo",             // {motorista_id, nome} — a quem este celular está vinculado
  };
  const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; } };
  const gravar = (k, v) => v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v));

  let cCelular, cGestor;
  const criar = chave => supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnon, {
    auth: { storageKey: chave, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const celular = () => cCelular ||= criar("vc.sb.celular");
  const gestor = () => cGestor ||= criar("vc.sb.gestor");

  // Erros do servidor viram frases que o motorista e o gerente entendem.
  const FRASES = {
    sem_senha_master: "O gestor ainda não criou a senha master (Área do gestor → Senha master).",
    muitas_tentativas: "Muitas senhas erradas. Espere 15 minutos e tente de novo.",
    motorista_inexistente: "Esse motorista não está mais cadastrado.",
    sessao_de_gestor: "Este aparelho está logado como gestor.",
    sessao_de_motorista: "Esta sessão é de motorista. Saia e entre de novo na Área do gestor.",
    so_gestor: "Só o gestor pode fazer isso.",
    senha_curta: "A senha precisa ter pelo menos 4 caracteres.",
    "23505": "Já existe um cadastro com esse nome/placa.",
    "23514": "Dado em formato inválido.",
  };
  function mensagem(e) {
    const t = String(e?.message || e || "");
    if (!navigator.onLine || /fetch|network|Failed to|Load failed/i.test(t)) return "Sem internet. Tente de novo quando tiver sinal.";
    if (/Invalid login credentials/i.test(t)) return "E-mail ou senha errados.";
    if (/Anonymous sign-ins are disabled/i.test(t)) return "No Supabase, ligue \"Anonymous sign-ins\" (Authentication → Providers).";
    for (const [k, v] of Object.entries(FRASES)) if (t.includes(k) || e?.code === k) return v;
    return "Erro no servidor: " + t;
  }
  const ok = ({ data, error }) => { if (error) throw error; return data; };

  /* ---------- Celular do motorista ---------- */
  async function sessaoCelular() {
    const c = celular();
    const { data } = await c.auth.getSession();
    if (data.session) return data.session;
    return ok(await c.auth.signInAnonymously()).session;
  }

  // Busca a lista de nomes e confere se este celular continua vinculado. Sem internet, fica o que está guardado.
  async function atualizar() {
    if (!ativa) return false;
    await sessaoCelular();
    const c = celular();
    const [lista, sou] = await Promise.all([ok(await c.rpc("listar_motoristas")), ok(await c.rpc("sou"))]);
    gravar(L.motoristas, lista);
    if (sou?.papel === "motorista") {
      gravar(L.vinculo, { motorista_id: sou.motorista_id, nome: sou.nome });
      const cams = ok(await c.from("caminhoes").select("placa, modelo").eq("ativo", true).order("placa"));
      gravar(L.caminhoes, cams);
      juntarFrota();
    } else gravar(L.vinculo, null); // o gestor desvinculou (ex.: celular perdido)
    return true;
  }

  async function vincular(motoristaId, senha) {
    await sessaoCelular();
    const r = ok(await celular().rpc("vincular_celular", { p_motorista: motoristaId, p_senha: senha }));
    if (!r.ok) return false;
    gravar(L.vinculo, { motorista_id: r.motorista_id, nome: r.nome });
    atualizar().catch(() => {});
    return true;
  }

  // Placas do servidor entram na lista da vistoria (FROTA, em dados.js) para ela reconhecer o caminhão.
  function juntarFrota() {
    if (typeof FROTA === "undefined") return;
    ler(L.caminhoes, []).forEach(c => { if (!FROTA.some(f => f.placa === c.placa)) FROTA.push({ placa: c.placa, modelo: c.modelo || "" }); });
  }

  /* ---------- Gestor ---------- */
  let papelGestor = null; // confirmado no servidor nesta abertura do app
  async function gestorLogado() {
    if (!ativa) return false;
    const { data } = await gestor().auth.getSession();
    if (!data.session) { papelGestor = null; return false; }
    if (papelGestor === data.session.user.id) return true;
    const sou = ok(await gestor().rpc("sou"));
    // Sessão anônima sem papel de gestor fica guardada (é usada para digitar a senha); a antiga, de e-mail, sai.
    if (sou?.papel !== "gestor") { if (!data.session.user?.is_anonymous) await gestor().auth.signOut(); return false; }
    papelGestor = data.session.user.id;
    return true;
  }
  // Sessão própria do aparelho do gestor (anônima). A senha master certa transforma essa sessão em gestor.
  async function sessaoGestor() {
    const { data } = await gestor().auth.getSession();
    if (data.session) return data.session;
    return ok(await gestor().auth.signInAnonymously()).session;
  }
  // Já existe senha master? (Se não existir, a primeira senha digitada na Área do gestor vira a senha master.)
  async function temSenhaMasterAntesDeEntrar() {
    await sessaoGestor();
    return ok(await gestor().rpc("tem_senha_master"));
  }
  async function entrarGestor(senha) {
    await sessaoGestor();
    const r = ok(await gestor().rpc("entrar_gestor", { p_senha: senha }));
    if (!r?.ok) return false;
    papelGestor = null;
    if (!await gestorLogado()) throw new Error("Não consegui confirmar o acesso de gestor. Tente de novo.");
    return true;
  }
  async function sairGestor() { papelGestor = null; await gestor().auth.signOut(); }

  const G = () => gestor();
  const adm = {
    motoristas: async () => ok(await G().from("motoristas").select("id, nome, telefone, ativo").order("nome")),
    celulares: async () => ok(await G().rpc("celulares_por_motorista")),
    novoMotorista: async (nome, telefone) => ok(await G().from("motoristas").insert({ nome, telefone: telefone || null })),
    importarMotoristas: async nomes => ok(await G().from("motoristas").insert(nomes.map(nome => ({ nome })))),
    salvarMotorista: async (id, campos) => ok(await G().from("motoristas").update(campos).eq("id", id)),
    desvincular: async id => ok(await G().rpc("desvincular_celulares", { p_motorista: id })),
    caminhoes: async () => ok(await G().from("caminhoes").select("id, placa, modelo, apelido, ativo").order("placa")),
    novoCaminhao: async c => ok(await G().from("caminhoes").insert(c)),
    salvarCaminhao: async (id, campos) => ok(await G().from("caminhoes").update(campos).eq("id", id)),
    temSenhaMaster: async () => ok(await G().rpc("tem_senha_master")),
    definirSenhaMaster: async nova => ok(await G().rpc("definir_senha_master", { p_nova: nova })),
  };

  if (ativa) juntarFrota();

  return {
    ativa, mensagem, atualizar, vincular,
    motoristas: () => ler(L.motoristas, []),
    vinculo: () => ler(L.vinculo, null),
    gestorLogado, entrarGestor, sairGestor, temSenhaMasterAntesDeEntrar, adm,
  };
})();
