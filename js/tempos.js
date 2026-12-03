/* Contas de tempo da rota (funções puras, sem tela). Também rodam no Node para os testes (tests/tempos.test.js). */
const Tempos = (() => {
  // "08:30" + dia "2026-12-03" → milissegundos. Fortaleza é sempre UTC-3 (sem horário de verão).
  const inicioDaRota = (dia, hhmm) => Date.parse(`${dia}T${hhmm || "08:00"}:00-03:00`);
  const hhmm = ms => new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Fortaleza", hour: "2-digit", minute: "2-digit" });

  // pernasS[i] = segundos dirigindo até a parada i (a última, se houver a mais, é a volta para a loja).
  // servicosMin[i] = minutos parado no cliente i. Devolve a chegada e a saída de cada parada e a volta à loja.
  function chegadas(inicioMs, pernasS, servicosMin) {
    let t = inicioMs;
    const paradas = servicosMin.map((min, i) => {
      t += (pernasS[i] || 0) * 1000;
      const chega = t;
      t += (min || 0) * 60000;
      return { chega, sai: t };
    });
    const volta = pernasS.length > servicosMin.length ? t + pernasS[servicosMin.length] * 1000 : null;
    return { paradas, volta, fim: volta ?? t };
  }

  const km = m => (m / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + " km";
  function duracao(s) {
    const min = Math.round(s / 60);
    if (min < 60) return `${min} min`;
    return `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
  }
  // Distância em linha reta (metros) entre dois pontos.
  function distancia(a, b) {
    const R = 6371000, rad = x => x * Math.PI / 180;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  return { inicioDaRota, hhmm, chegadas, km, duracao, distancia };
})();
if (typeof module !== "undefined") module.exports = Tempos;
