/* Relatório da vistoria: versão na tela (HTML) e PDF para mandar no WhatsApp. */
const Relatorio = (() => {
  const titulo = v => `Vistoria de ${v.momento === "SAIDA" ? "saída" : "retorno"}`;
  const grupos = v => {
    const g = new Map();
    itensAtivos(v.momento).forEach(i => { if (!g.has(i.grupo)) g.set(i.grupo, []); g.get(i.grupo).push(i); });
    return g;
  };
  const textoResultado = (v, r) => r.bloqueado
    ? (v.momento === "SAIDA" ? "NÃO SAIR com este caminhão" : "Caminhão precisa de conserto")
    : (v.momento === "SAIDA" ? "Caminhão liberado" : "Retorno registrado");

  /* ---------- Na tela ---------- */
  function html(v) {
    const r = resumo(v);
    const linhas = [...grupos(v)].map(([nome, its]) => `<section class="cartao rel-grupo"><h4>${nome}</h4>${its.map(i => {
      const x = v.resp[i.id] || {};
      const foto = x.foto && Fotos.urlPronta(x.foto);
      const info = [x.tipoProb, x.obs].filter(Boolean).map(esc).join(" — ");
      return `<div class="rel-item"><span>${i.critico ? "<b>[Crítico]</b> " : ""}${i.nome}</span><span class="st ${classeValor(x.v)}">${ROTULO_VALOR[x.v] || "—"}</span>
        ${info ? `<span class="info">${info}</span>` : ""}${foto ? `<span class="fotos"><a href="${foto}" target="_blank"><img src="${foto}" alt="Foto: ${i.nome}"></a></span>` : ""}</div>`;
    }).join("")}</section>`).join("");
    return `
      <div class="rel-banner ${r.bloqueado ? "bloqueado" : "liberado"}">
        <h3>${textoResultado(v, r)}</h3>
        <p>${r.bloqueado ? `Defeito crítico em: ${r.criticos.map(i => i.nome).join("; ")}` : r.problemas.length ? `${r.problemas.length} item(ns) com atenção` : "Tudo certo com o caminhão"}</p>
      </div>
      <section class="cartao"><dl class="rel-dl">
        <dt>Tipo</dt><dd>${titulo(v)}</dd>${linhasIdent(v)}<dt>Itens</dt><dd>${r.ativos.length} verificados · ${r.problemas.length} com problema</dd>
      </dl></section>
      ${r.problemas.length ? `<section class="cartao rel-grupo"><h4>Itens com problema</h4>${r.problemas.map(i => {
        const x = v.resp[i.id], foto = x.foto && Fotos.urlPronta(x.foto);
        return `<div class="rel-item"><span>${i.critico ? "<b>[Crítico]</b> " : ""}${i.nome}</span><span class="st ${classeValor(x.v)}">${ROTULO_VALOR[x.v]}</span>
          <span class="info">${[x.tipoProb, x.obs].filter(Boolean).map(esc).join(" — ")}</span>${foto ? `<span class="fotos"><a href="${foto}" target="_blank"><img src="${foto}" alt="Foto: ${i.nome}"></a></span>` : ""}</div>`;
      }).join("")}</section>` : ""}
      ${linhas}
      <button class="btn-excluir" id="btn-excluir">Apagar esta vistoria do celular</button>`;
  }

  /* ---------- PDF ---------- */
  const COR = { verde: [15, 81, 50], ok: [21, 128, 61], atencao: [245, 164, 0], defeito: [217, 45, 32], na: [139, 151, 159], suave: [94, 107, 100], tinta: [23, 33, 28], linha: [201, 208, 203] };
  const corValor = v => COR[classeValor(v)] || COR.suave;

  async function pdf(v) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const W = 210, H = 297, M = 14, L = W - 2 * M;
    const r = resumo(v);
    let y = 0;

    const cor = c => doc.setTextColor(...c);
    const fonte = (tam, estilo = "normal") => { doc.setFont("helvetica", estilo); doc.setFontSize(tam); };
    const espaco = h => { if (y + h > H - 16) { doc.addPage(); y = M; } };
    const texto = (t, x, larg, tam, estilo, c = COR.tinta, alt = 0.42) => {
      fonte(tam, estilo); cor(c);
      const ls = doc.splitTextToSize(String(t), larg);
      doc.text(ls, x, y + tam * 0.35);
      return ls.length * tam * alt;
    };

    // Cabeçalho
    doc.setFillColor(...COR.verde); doc.rect(0, 0, W, 26, "F");
    fonte(18, "bold"); cor([255, 255, 255]); doc.text(NOME_EMPRESA, M, 11);
    fonte(11); doc.text(`${titulo(v)} · ${v.placa} · ${fmtData(v.fim)}`, M, 18.5);
    y = 32;

    // Resultado
    const corRes = r.bloqueado ? COR.defeito : COR.ok;
    const sub = r.bloqueado ? `Defeito crítico em: ${r.criticos.map(i => i.nome).join("; ")}` : r.problemas.length ? `${r.problemas.length} item(ns) com atenção` : "Tudo certo com o caminhão";
    fonte(10); const subL = doc.splitTextToSize(sub, L - 8);
    const hRes = 12 + subL.length * 4.4;
    doc.setFillColor(...corRes); doc.roundedRect(M, y, L, hRes, 2, 2, "F");
    fonte(15, "bold"); cor([255, 255, 255]); doc.text(textoResultado(v, r), M + 4, y + 7.5);
    fonte(10); doc.text(subL, M + 4, y + 13);
    y += hRes + 6;

    // Identificação
    const ident = [["Motorista", v.motorista], ["Placa", v.placa], ["Modelo", v.modelo], ["Data", fmtData(v.inicio)], ["Início", fmtHora(v.inicio)], ["Fim", fmtHora(v.fim)], ["Duração", fmtDuracao(v.fim - v.inicio)], ["Itens", `${r.ativos.length} verificados · ${r.problemas.length} com problema`]];
    ident.forEach(([k, val], n) => {
      const col = n % 2, x = M + col * (L / 2);
      if (col === 0 && n) y += 10;
      fonte(8); cor(COR.suave); doc.text(k.toUpperCase(), x, y);
      fonte(11, "bold"); cor(COR.tinta); doc.text(doc.splitTextToSize(String(val), L / 2 - 4)[0], x, y + 4.5);
    });
    y += 12;

    // Itens com problema (com fotos grandes)
    if (r.problemas.length) {
      espaco(14);
      y += texto("Itens com problema", M, L, 14, "bold", COR.tinta) + 2;
      for (const i of r.problemas) {
        const x = v.resp[i.id];
        const img = x.foto ? await Fotos.paraPdf(x.foto) : null;
        const fw = 62, fh = img ? Math.min(62, fw * img.h / img.w) : 0;
        fonte(11, "bold"); const nomeL = doc.splitTextToSize(`${i.critico ? "[Crítico] " : ""}${i.nome}`, img ? L - fw - 6 : L);
        fonte(10); const infoL = doc.splitTextToSize([ROTULO_VALOR[x.v], x.tipoProb, x.obs].filter(Boolean).join(" — "), img ? L - fw - 6 : L);
        const hTxt = nomeL.length * 4.8 + infoL.length * 4.4 + 4;
        const h = Math.max(hTxt, fh) + 4;
        espaco(h);
        doc.setDrawColor(...COR.linha); doc.line(M, y, M + L, y); y += 3;
        doc.setFillColor(...corValor(x.v)); doc.rect(M, y, 1.4, h - 5, "F");
        fonte(11, "bold"); cor(COR.tinta); doc.text(nomeL, M + 4, y + 4);
        fonte(10); cor(corValor(x.v)); doc.text(infoL, M + 4, y + 4 + nomeL.length * 4.8);
        if (img) doc.addImage(img.dataUrl, "JPEG", M + L - fw, y, fw, fh);
        y += h - 3;
      }
      y += 6;
    }

    // Checklist completo
    espaco(14);
    y += texto("Checklist completo", M, L, 14, "bold", COR.tinta) + 2;
    for (const [nome, its] of grupos(v)) {
      espaco(12);
      doc.setFillColor(232, 235, 232); doc.rect(M, y, L, 7, "F");
      fonte(10, "bold"); cor(COR.verde); doc.text(nome, M + 2, y + 4.8); y += 9;
      for (const i of its) {
        const x = v.resp[i.id] || {};
        fonte(9.5); const nl = doc.splitTextToSize(`${i.critico ? "[Crítico] " : ""}${i.nome}`, L - 34);
        espaco(nl.length * 4.2 + 1.5);
        cor(COR.tinta); doc.text(nl, M + 2, y + 3.4);
        fonte(9.5, "bold"); cor(corValor(x.v)); doc.text(ROTULO_VALOR[x.v] || "—", M + L - 2, y + 3.4, { align: "right" });
        y += nl.length * 4.2 + 1.5;
      }
      y += 2;
    }

    // Demais fotos (as que não são de problema, ex.: pneus e extintor)
    const outras = r.ativos.filter(i => v.resp[i.id]?.foto && !problema(v.resp[i.id]));
    if (outras.length) {
      espaco(14); y += 4;
      y += texto("Fotos", M, L, 14, "bold", COR.tinta) + 2;
      const col = 3, gap = 4, fw = (L - gap * (col - 1)) / col, fh = fw * 0.75;
      for (let n = 0; n < outras.length; n++) {
        const c = n % col;
        if (c === 0) espaco(fh + 10);
        const i = outras[n], img = await Fotos.paraPdf(v.resp[i.id].foto);
        const x = M + c * (fw + gap);
        if (img) {
          // encaixa a foto no quadro sem distorcer
          const k = Math.min(fw / img.w, fh / img.h), iw = img.w * k, ih = img.h * k;
          doc.addImage(img.dataUrl, "JPEG", x + (fw - iw) / 2, y + (fh - ih) / 2, iw, ih);
        }
        fonte(8); cor(COR.suave); doc.text(doc.splitTextToSize(i.nome, fw)[0], x, y + fh + 3.5);
        if (c === col - 1 || n === outras.length - 1) y += fh + 8;
      }
    }

    // Rodapé em todas as páginas
    const total = doc.getNumberOfPages();
    for (let p = 1; p <= total; p++) {
      doc.setPage(p); fonte(8); cor(COR.suave);
      doc.text(`${NOME_EMPRESA} · ${v.placa} · ${v.motorista} · gerado em ${fmtData(Date.now())} ${fmtHM(Date.now())}`, M, H - 8);
      doc.text(`${p}/${total}`, W - M, H - 8, { align: "right" });
    }
    return doc.output("blob");
  }

  function nomeArquivo(v) {
    const d = new Date(v.fim), p = n => String(n).padStart(2, "0");
    return `vistoria-${v.momento === "SAIDA" ? "saida" : "retorno"}-${v.placa}-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.pdf`;
  }

  let ocupado = false;
  async function compartilhar(v) {
    if (ocupado) return; ocupado = true;
    toast("Gerando o PDF…");
    try {
      await carregarFotosDaVistoria(v);
      const blob = await pdf(v);
      const arquivo = new File([blob], nomeArquivo(v), { type: "application/pdf" });
      const r = resumo(v);
      if (window.ReactNativeWebView) { await mandarParaCelular(arquivo); return; }
      const texto =`${titulo(v)} · ${v.placa} · ${v.motorista} · ${fmtData(v.fim)} ${fmtHM(v.fim)} · ${textoResultado(v, r)}`;
      if (navigator.canShare && navigator.canShare({ files: [arquivo] })) {
        try { await navigator.share({ files: [arquivo], title: titulo(v), text: texto }); return; }
        catch (e) { if (e.name === "AbortError") return; }
      }
      await baixar(arquivo);
    } catch (e) {
      console.error(e); toast("Não consegui gerar o PDF. Tente de novo.");
    } finally { ocupado = false; }
  }
  // Dentro do app Expo (celular): manda o PDF para o lado nativo, que abre o "Compartilhar" (WhatsApp etc.).
  async function mandarParaCelular(arquivo) {
    const dataUrl = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(arquivo); });
    window.ReactNativeWebView.postMessage(JSON.stringify({ tipo: "pdf", nome: arquivo.name, base64: dataUrl.split(",")[1] }));
  }
  // Dentro de um artefato do Claude o download passa pelo próprio Claude.
  let downloadsClaude = null;
  if (window.claude && typeof window.claude.use === "function")
    window.claude.use("downloads").then(d => { downloadsClaude = d; }).catch(() => {});
  async function baixar(arquivo) {
    if (downloadsClaude) {
      try { await downloadsClaude.save({ filename: arquivo.name, data: arquivo }); toast("PDF salvo. Mande pelo WhatsApp como documento."); }
      catch (e) { toast(e && e.code === "declined" ? "Download cancelado." : "Não deu para salvar o PDF aqui. Abra o app pelo link do site."); }
      return;
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(arquivo); a.download = arquivo.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast("PDF salvo em Downloads. Mande pelo WhatsApp como documento.");
  }

  return { html, pdf, compartilhar, nomeArquivo };
})();
