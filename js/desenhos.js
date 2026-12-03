/* Desenhos SVG do caminhão — copiados do protótipo */
const INK="#2B3530", PNEU="#1D2420", VIDRO="#BFD8E6", LATA="#F7F8F7", CAB="#E9EEEA";
function lateral(direita){
  const extra = direita
    ? `<rect x="410" y="338" width="130" height="44" rx="4" fill="#5E6B64" stroke="${INK}" stroke-width="3"/><rect x="425" y="348" width="40" height="8" fill="#8B979F"/>`
    : `<rect x="410" y="338" width="130" height="44" rx="21" fill="#AEB8B2" stroke="${INK}" stroke-width="3"/><circle cx="440" cy="348" r="6" fill="${INK}"/>
       <ellipse cx="640" cy="362" rx="38" ry="24" fill="${PNEU}"/><ellipse cx="640" cy="362" rx="16" ry="9" fill="#55605A"/>`;
  return `<svg viewBox="0 0 1000 440" role="img" aria-label="Caminhão visto pela ${direita?'direita':'esquerda'}">
  <line x1="10" y1="414" x2="990" y2="414" stroke="#C9D0CB" stroke-width="4" stroke-dasharray="24 14"/>
  <g ${direita?'transform="translate(1000 0) scale(-1 1)"':''}>
   <rect x="320" y="50" width="640" height="270" rx="6" fill="${LATA}" stroke="${INK}" stroke-width="4"/>
   ${[130,210].map(y=>`<line x1="330" y1="${y}" x2="950" y2="${y}" stroke="#DCE1DD" stroke-width="3"/>`).join('')}
   <rect x="330" y="298" width="620" height="12" fill="url(#refl${direita?1:0})"/>
   <defs><pattern id="refl${direita?1:0}" width="40" height="12" patternUnits="userSpaceOnUse"><rect width="20" height="12" fill="#D92D20"/><rect x="20" width="20" height="12" fill="#fff"/></pattern></defs>
   <rect x="70" y="322" width="890" height="18" rx="3" fill="${INK}"/>
   ${extra}
   <path d="M70 330 L70 178 Q74 118 128 108 L300 98 L300 330 Z" fill="${CAB}" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/>
   <path d="M80 186 L96 132 Q104 122 132 119 L140 119 L140 192 Z" fill="${VIDRO}" stroke="${INK}" stroke-width="3"/>
   <rect x="152" y="116" width="134" height="200" rx="6" fill="none" stroke="${INK}" stroke-width="3"/>
   <rect x="164" y="126" width="110" height="78" rx="6" fill="${VIDRO}" stroke="${INK}" stroke-width="3"/>
   <rect x="250" y="226" width="24" height="7" rx="3" fill="${INK}"/>
   <rect x="166" y="322" width="56" height="8" fill="#55605A"/><rect x="166" y="340" width="56" height="8" fill="#55605A"/>
   <line x1="98" y1="152" x2="58" y2="146" stroke="${INK}" stroke-width="5"/>
   <rect x="36" y="112" width="24" height="72" rx="5" fill="#55605A" stroke="${INK}" stroke-width="3"/>
   <rect x="38" y="300" width="56" height="40" rx="5" fill="#55605A" stroke="${INK}" stroke-width="3"/>
   <rect x="62" y="268" width="18" height="24" rx="3" fill="#FFE08A" stroke="${INK}" stroke-width="3"/>
   <path d="M132 334 A60 60 0 0 1 248 334" fill="none" stroke="${INK}" stroke-width="6"/>
   <rect x="740" y="310" width="128" height="14" rx="5" fill="#55605A" stroke="${INK}" stroke-width="2"/>
   ${[190,800].map(x=>`<circle cx="${x}" cy="372" r="42" fill="${PNEU}"/><circle cx="${x}" cy="372" r="19" fill="#8B979F"/><circle cx="${x}" cy="372" r="6" fill="${INK}"/>`).join('')}
  </g></svg>`;
}
function frente(){
  return `<svg viewBox="0 0 600 440" role="img" aria-label="Caminhão visto de frente">
  <line x1="10" y1="424" x2="590" y2="424" stroke="#C9D0CB" stroke-width="4" stroke-dasharray="20 12"/>
  ${[140,400].map(x=>`<rect x="${x}" y="356" width="60" height="64" rx="10" fill="${PNEU}"/>`).join('')}
  <rect x="110" y="50" width="380" height="300" rx="24" fill="${CAB}" stroke="${INK}" stroke-width="4"/>
  <rect x="138" y="78" width="324" height="128" rx="14" fill="${VIDRO}" stroke="${INK}" stroke-width="3"/>
  <line x1="190" y1="198" x2="290" y2="160" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
  <line x1="320" y1="198" x2="420" y2="160" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
  <rect x="200" y="226" width="200" height="74" rx="8" fill="#fff" stroke="${INK}" stroke-width="3"/>
  ${[242,258,274].map(y=>`<line x1="214" y1="${y}" x2="386" y2="${y}" stroke="#AEB8B2" stroke-width="5"/>`).join('')}
  <rect x="136" y="282" width="64" height="30" rx="6" fill="#FFE08A" stroke="${INK}" stroke-width="3"/>
  <rect x="400" y="282" width="64" height="30" rx="6" fill="#FFE08A" stroke="${INK}" stroke-width="3"/>
  <rect x="94" y="324" width="412" height="40" rx="7" fill="#55605A" stroke="${INK}" stroke-width="3"/>
  <rect x="256" y="331" width="88" height="26" rx="3" fill="#fff" stroke="${INK}" stroke-width="2"/><rect x="256" y="331" width="88" height="6" fill="#1F4FA3"/>
  <line x1="112" y1="112" x2="78" y2="108" stroke="${INK}" stroke-width="5"/><line x1="488" y1="112" x2="522" y2="108" stroke="${INK}" stroke-width="5"/>
  <rect x="58" y="84" width="22" height="66" rx="5" fill="#55605A" stroke="${INK}" stroke-width="3"/>
  <rect x="520" y="84" width="22" height="66" rx="5" fill="#55605A" stroke="${INK}" stroke-width="3"/>
  </svg>`;
}
function traseira(){
  return `<svg viewBox="0 0 600 440" role="img" aria-label="Caminhão visto por trás">
  <line x1="10" y1="428" x2="590" y2="428" stroke="#C9D0CB" stroke-width="4" stroke-dasharray="20 12"/>
  ${[150,385].map(x=>`<rect x="${x}" y="362" width="66" height="62" rx="10" fill="${PNEU}"/>`).join('')}
  <rect x="80" y="25" width="440" height="322" rx="6" fill="${LATA}" stroke="${INK}" stroke-width="4"/>
  <line x1="300" y1="30" x2="300" y2="318" stroke="${INK}" stroke-width="3"/>
  ${[268,332].map(x=>`<line x1="${x}" y1="40" x2="${x}" y2="312" stroke="#8B979F" stroke-width="6" stroke-linecap="round"/>`).join('')}
  <rect x="258" y="170" width="20" height="40" rx="4" fill="${INK}"/><rect x="322" y="170" width="20" height="40" rx="4" fill="${INK}"/>
  ${[70,160,250].map(y=>`<rect x="86" y="${y}" width="10" height="26" fill="${INK}"/><rect x="504" y="${y}" width="10" height="26" fill="${INK}"/>`).join('')}
  <defs><pattern id="reflT" width="30" height="12" patternUnits="userSpaceOnUse"><rect width="15" height="12" fill="#D92D20"/><rect x="15" width="15" height="12" fill="#fff"/></pattern></defs>
  <rect x="86" y="322" width="428" height="12" fill="url(#reflT)"/>
  <rect x="110" y="346" width="380" height="14" fill="${INK}"/>
  <rect x="98" y="350" width="54" height="26" rx="4" fill="#E86A5F" stroke="${INK}" stroke-width="3"/>
  <rect x="448" y="350" width="54" height="26" rx="4" fill="#E86A5F" stroke="${INK}" stroke-width="3"/>
  <rect x="262" y="356" width="76" height="26" rx="3" fill="#fff" stroke="${INK}" stroke-width="2"/><rect x="262" y="356" width="76" height="6" fill="#1F4FA3"/>
  <rect x="120" y="388" width="360" height="16" rx="3" fill="#55605A" stroke="${INK}" stroke-width="2"/>
  </svg>`;
}
function cabine(){
  return `<svg viewBox="0 0 600 440" role="img" aria-label="Cabine vista por dentro, de cima">
  <rect x="40" y="36" width="520" height="376" rx="34" fill="#F1F3F1" stroke="${INK}" stroke-width="4"/>
  <rect x="62" y="56" width="476" height="96" rx="22" fill="#55605A" stroke="${INK}" stroke-width="3"/>
  <circle cx="160" cy="104" r="24" fill="#2B3530" stroke="#AEB8B2" stroke-width="3"/><circle cx="222" cy="104" r="24" fill="#2B3530" stroke="#AEB8B2" stroke-width="3"/>
  <rect x="300" y="84" width="130" height="40" rx="6" fill="#2B3530"/><circle cx="460" cy="104" r="10" fill="#F5A400"/>
  <circle cx="190" cy="186" r="48" fill="none" stroke="${INK}" stroke-width="11"/><circle cx="190" cy="186" r="12" fill="${INK}"/>
  <rect x="290" y="205" width="20" height="44" rx="8" fill="${INK}"/><circle cx="300" cy="203" r="13" fill="${INK}"/>
  <rect x="126" y="252" width="128" height="132" rx="20" fill="#AEB8B2" stroke="${INK}" stroke-width="3"/>
  <rect x="346" y="252" width="128" height="132" rx="20" fill="#AEB8B2" stroke="${INK}" stroke-width="3"/>
  <line x1="138" y1="262" x2="242" y2="372" stroke="#55605A" stroke-width="6"/>
  <rect x="516" y="196" width="28" height="74" rx="11" fill="#D92D20" stroke="${INK}" stroke-width="3"/>
  <rect x="522" y="186" width="16" height="12" fill="${INK}"/>
  </svg>`;
}
function motor(){
  return `<svg viewBox="0 0 600 440" role="img" aria-label="Compartimento do motor">
  <rect x="40" y="40" width="520" height="330" rx="22" fill="#DDE2DE" stroke="${INK}" stroke-width="4"/>
  <ellipse cx="300" cy="95" rx="92" ry="24" fill="none" stroke="${INK}" stroke-width="7"/>
  <circle cx="230" cy="95" r="18" fill="#8B979F" stroke="${INK}" stroke-width="3"/><circle cx="370" cy="95" r="18" fill="#8B979F" stroke="${INK}" stroke-width="3"/>
  <rect x="200" y="138" width="200" height="156" rx="12" fill="#55605A" stroke="${INK}" stroke-width="3"/>
  ${[170,200,230,260].map(y=>`<line x1="215" y1="${y}" x2="385" y2="${y}" stroke="#6E7B74" stroke-width="5"/>`).join('')}
  <circle cx="300" cy="196" r="13" fill="#F5A400" stroke="${INK}" stroke-width="3"/><line x1="300" y1="209" x2="300" y2="250" stroke="#F5A400" stroke-width="5"/>
  <rect x="94" y="78" width="62" height="74" rx="12" fill="#CDE6F2" stroke="${INK}" stroke-width="3"/><rect x="94" y="110" width="62" height="42" rx="0" fill="#7FBFE0" opacity=".7"/>
  <rect x="446" y="84" width="56" height="62" rx="10" fill="#F6EFC8" stroke="${INK}" stroke-width="3"/>
  <rect x="446" y="268" width="56" height="62" rx="10" fill="#F3D8C4" stroke="${INK}" stroke-width="3"/>
  <line x1="40" y1="388" x2="560" y2="388" stroke="#C9D0CB" stroke-width="4" stroke-dasharray="20 12"/>
  <ellipse cx="300" cy="410" rx="46" ry="11" fill="#2B3530" opacity=".55"/>
  </svg>`;
}
const DESENHOS = {lateral_esquerda:()=>lateral(false),lateral_direita:()=>lateral(true),frente,traseira,cabine,motor};
