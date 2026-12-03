/* Fotos: diminui o tamanho (para não lotar o celular) e carimba data, hora e placa na própria foto. */
const Fotos = (() => {
  const LADO_MAX = 1280, QUALIDADE = 0.72;
  const urls = new Map(); // id da foto -> endereço temporário para mostrar na tela

  async function carregarImagem(arquivo) {
    if ("createImageBitmap" in window) {
      try { return await createImageBitmap(arquivo, { imageOrientation: "from-image" }); } catch (e) { /* cai no plano B */ }
    }
    return new Promise((ok, erro) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = erro;
      img.src = URL.createObjectURL(arquivo);
    });
  }

  // Devolve um Blob JPEG reduzido com carimbo na parte de baixo.
  async function preparar(arquivo, carimbo) {
    const img = await carregarImagem(arquivo);
    const w0 = img.width, h0 = img.height;
    const escala = Math.min(1, LADO_MAX / Math.max(w0, h0));
    const w = Math.round(w0 * escala), h = Math.round(h0 * escala);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0, w, h);
    if (img.close) img.close();

    const fonte = Math.max(14, Math.round(w / 38));
    const faixa = Math.round(fonte * 1.9);
    g.fillStyle = "rgba(0,0,0,.55)";
    g.fillRect(0, h - faixa, w, faixa);
    g.fillStyle = "#fff";
    g.font = `600 ${fonte}px Barlow, system-ui, sans-serif`;
    g.textBaseline = "middle";
    let texto = carimbo;
    while (g.measureText(texto).width > w - fonte && texto.length > 10) texto = texto.slice(0, -2);
    if (texto !== carimbo) texto = texto.slice(0, -1) + "…";
    g.fillText(texto, Math.round(fonte * 0.6), h - faixa / 2);

    return new Promise(ok => c.toBlob(ok, "image/jpeg", QUALIDADE));
  }

  async function url(id) {
    if (!id) return null;
    if (urls.has(id)) return urls.get(id);
    const f = await Banco.foto(id);
    if (!f) return null;
    const u = URL.createObjectURL(f.blob);
    urls.set(id, u);
    return u;
  }
  function urlPronta(id) { return urls.get(id) || null; }
  function guardarUrl(id, blob) { const u = URL.createObjectURL(blob); urls.set(id, u); return u; }

  // Para o PDF: foto como dataURL JPEG + medidas.
  async function paraPdf(id) {
    const f = await Banco.foto(id);
    if (!f) return null;
    const dataUrl = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f.blob); });
    const dims = await new Promise(ok => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => ok({ w: 4, h: 3 }); i.src = dataUrl; });
    return { dataUrl, ...dims };
  }

  return { preparar, url, urlPronta, guardarUrl, paraPdf };
})();
