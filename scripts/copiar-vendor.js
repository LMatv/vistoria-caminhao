// Copia jsPDF, supabase-js e as fontes de node_modules para app/ (rodar depois de "npm install" se atualizar versões).
const fs = require("fs"), path = require("path");
const R = path.join(__dirname, ".."), nm = p => path.join(R, "node_modules", p);
fs.copyFileSync(nm("jspdf/dist/jspdf.umd.min.js"), path.join(R, "app/vendor/jspdf.umd.min.js"));
fs.copyFileSync(nm("@supabase/supabase-js/dist/umd/supabase.js"), path.join(R, "app/vendor/supabase.js"));
for (const f of ["barlow/files/barlow-latin-400-normal.woff2", "barlow/files/barlow-latin-600-normal.woff2", "barlow-condensed/files/barlow-condensed-latin-600-normal.woff2", "barlow-condensed/files/barlow-condensed-latin-700-normal.woff2"])
  fs.copyFileSync(nm("@fontsource/" + f), path.join(R, "app/fonts", path.basename(f)));
console.log("ok");
