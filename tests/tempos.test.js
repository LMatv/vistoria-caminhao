const { test } = require("node:test");
const assert = require("node:assert/strict");
const T = require("../app/js/tempos.js");

test("horário de chegada em cada cliente soma direção + tempo parado", () => {
  const ini = T.inicioDaRota("2026-12-03", "08:00");
  const r = T.chegadas(ini, [600, 300, 900], [10, 15]); // 10 min até o 1º, 5 até o 2º, 15 de volta
  assert.equal(T.hhmm(r.paradas[0].chega), "08:10");
  assert.equal(T.hhmm(r.paradas[0].sai), "08:20");
  assert.equal(T.hhmm(r.paradas[1].chega), "08:25");
  assert.equal(T.hhmm(r.volta), "08:55");
});
test("sem volta para a loja, o fim é a saída do último cliente", () => {
  const r = T.chegadas(T.inicioDaRota("2026-12-03", "13:30"), [60], [10]);
  assert.equal(r.volta, null);
  assert.equal(T.hhmm(r.fim), "13:41");
});
test("formatos de km e duração", () => {
  assert.equal(T.km(15043), "15,0 km");
  assert.equal(T.duracao(1546), "26 min");
  assert.equal(T.duracao(5520), "1h32");
});
test("distância em linha reta (loja → Beira Mar ≈ 4,4 km)", () => {
  const d = T.distancia({ lat: -3.7336, lng: -38.5236 }, { lat: -3.7239, lng: -38.4852 });
  assert.ok(d > 4200 && d < 4600, String(d));
});
