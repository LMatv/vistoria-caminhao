/* "Calcular melhor rota" — versão gratuita (OpenStreetMap), sem cartão e sem conta.
   1) Acha cada endereço no mapa (Nominatim). O resultado fica guardado no aparelho para não perguntar de novo.
   2) Pede a melhor ordem saindo da loja e voltando para ela (OSRM "trip": problema do caixeiro-viajante).
   Não considera trânsito: aplica uma margem para caminhão na cidade (FATOR_CAMINHAO).
   Quando o Google (Routes API) for ligado no servidor, o cálculo passa a usar o trânsito.                    */
const Otimizar = (() => {
  const NOMINATIM = "https://nominatim.openstreetmap.org/search";
  const OSRM = "https://router.project-osrm.org";
  const FATOR_CAMINHAO = 1.3;  // OSRM calcula carro com rua livre; caminhão em Fortaleza demora uns 30% a mais
  const VIEWBOX = "-38.80,-3.55,-38.30,-4.10"; // região metropolitana de Fortaleza
  const CACHE = "vc.geo";

  const esperar = ms => new Promise(ok => setTimeout(ok, ms));
  let ultimaBusca = 0; // o Nominatim gratuito aceita 1 pedido por segundo
  async function buscar(params) {
    const falta = 1100 - (Date.now() - ultimaBusca);
    if (falta > 0) await esperar(falta);
    ultimaBusca = Date.now();
    const r = await fetch(NOMINATIM + "?" + new URLSearchParams({ format: "jsonv2", limit: "1", countrycodes: "br", addressdetails: "1", "accept-language": "pt-BR", ...params }));
    if (!r.ok) throw new Error("Serviço de mapas respondeu " + r.status);
    return (await r.json())[0] || null;
  }

  const chave = e => String(e).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
  const lerCache = () => { try { return JSON.parse(localStorage.getItem(CACHE)) || {}; } catch { return {}; } };

  // Endereço digitado → {lat, lng, exato, achado}. Tenta com bairro, depois sem bairro, depois o Brasil todo.
  async function localizar(endereco) {
    const cache = lerCache(), k = chave(endereco);
    if (cache[k]) return cache[k];
    const temCidade = /fortaleza|caucaia|maracana|eusebio|aquiraz|pacatuba|maranguape|itaitinga|horizonte|pacajus/i.test(endereco);
    const completo = temCidade ? endereco : `${endereco}, Fortaleza, Ceará`;
    const semBairro = endereco.split(/\s+-\s+/)[0];
    const tentativas = [
      { q: completo, viewbox: VIEWBOX, bounded: "1" },
      ...(semBairro !== endereco ? [{ q: temCidade ? semBairro : `${semBairro}, Fortaleza, Ceará`, viewbox: VIEWBOX, bounded: "1" }] : []),
      { q: completo },
    ];
    for (const t of tentativas) {
      const r = await buscar(t);
      if (r) {
        const achado = { lat: +r.lat, lng: +r.lon, exato: !!r.address?.house_number, achado: r.display_name.split(",").slice(0, 4).join(",") };
        cache[k] = achado;
        localStorage.setItem(CACHE, JSON.stringify(cache));
        return achado;
      }
    }
    return null;
  }

  const coords = pts => pts.map(p => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
  async function osrm(caminho) {
    const r = await fetch(OSRM + caminho);
    const d = await r.json().catch(() => ({}));
    if (d.code !== "Ok") throw new Error(d.message || "Serviço de rotas indisponível (" + r.status + ")");
    return d;
  }

  /* Calcula a melhor ordem. loja = {lat, lng}; paradas = [{endereco, lat?, lng?}].
     aoProgresso(texto) mostra o andamento. Devolve a ordem nova e o tempo/distância de cada trecho. */
  async function calcular(loja, paradas, aoProgresso = () => {}) {
    const naoAchados = [];
    for (let i = 0; i < paradas.length; i++) {
      const p = paradas[i];
      if (p.lat != null && p.lng != null) continue;
      aoProgresso(`Localizando endereços ${i + 1} de ${paradas.length}…`);
      const g = await localizar(p.endereco);
      if (g) Object.assign(p, { lat: g.lat, lng: g.lng, exato: g.exato, achado: g.achado });
      else naoAchados.push(i);
    }
    if (naoAchados.length) return { naoAchados };

    aoProgresso("Calculando a melhor ordem…");
    const pontos = [loja, ...paradas];
    const [trip, atual] = await Promise.all([
      osrm(`/trip/v1/driving/${coords(pontos)}?source=first&roundtrip=true&overview=false`),
      osrm(`/route/v1/driving/${coords([...pontos, loja])}?overview=false`), // a ordem que estava, para comparar
    ]);
    // waypoints[k].waypoint_index = posição do ponto k na viagem calculada (a loja é a posição 0)
    const ordem = trip.waypoints.slice(1).map((w, i) => ({ i, pos: w.waypoint_index })).sort((a, b) => a.pos - b.pos).map(x => x.i);
    const pernas = trip.trips[0].legs.map(l => ({ distM: Math.round(l.distance), durS: Math.round(l.duration * FATOR_CAMINHAO) }));
    const total = trip.trips[0], antes = atual.routes[0];
    return {
      ordem, pernas,
      distM: Math.round(total.distance), dirigirS: Math.round(total.duration * FATOR_CAMINHAO),
      economiaM: Math.max(0, Math.round(antes.distance - total.distance)),
      economiaS: Math.max(0, Math.round((antes.duration - total.duration) * FATOR_CAMINHAO)),
    };
  }

  // A loja: coordenada conferida no OpenStreetMap (Av. Heráclito Graça, 111 - Centro).
  const loja = () => ({ lat: LOJA.lat, lng: LOJA.lng });

  return { calcular, localizar, loja, FATOR_CAMINHAO };
})();
