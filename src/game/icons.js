const S = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
const F = 'fill="currentColor"';

const PATHS = {
  ingot: `<path d="M5 14l3-6h11l3 6-3 3H8z" fill="currentColor" opacity=".22"/><path d="M5 14l3-6h11l3 6-3 3H8z" ${S}/><path d="M5 14h17M8 11h11" ${S} opacity=".5"/>`,
  ore: `<path d="M12 3l7 4 2 8-5 6H7l-4-6 3-8z" fill="currentColor" opacity=".2"/><path d="M12 3l7 4 2 8-5 6H7l-4-6 3-8z" ${S}/><path d="M9 8l4 3 3-2M10 15l4-4" ${S}/>`,
  crystal: `<path d="M12 2l5 7-2 12H9L7 9z" fill="currentColor" opacity=".25"/><path d="M12 2l5 7-2 12H9L7 9z" ${S}/><path d="M12 2v19M7 9h10" ${S}/>`,
  salt: `<rect x="4" y="7" width="8" height="8" fill="currentColor" opacity=".2" stroke="currentColor"/><rect x="11" y="11" width="8" height="8" fill="currentColor" opacity=".3" stroke="currentColor"/>`,
  diamond: `<path d="M7 4h10l4 5-9 12L3 9z" fill="currentColor" opacity=".22"/><path d="M7 4h10l4 5-9 12L3 9z" ${S}/><path d="M3 9h18M12 21L9 9l3-5 3 5z" ${S}/>`,
  ion: `<circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="8" ${S} stroke-dasharray="4 3"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(-30 12 12)" ${S}/>`,
  kelp: `<path d="M12 22C8 17 16 13 11 8S14 3 12 1M11 17c-5 0-7-3-6-6 4 0 6 2 6 6zm2-5c5 0 7-3 6-6-4 0-6 2-6 6z" ${S}/>`,
  coral: `<path d="M12 21V9m0 5L6 10m6 2 6-5M6 10V5m0 5L3 7m15 0V3m0 4 3-2" ${S}/>`,
  mushroom: `<path d="M4 12C4 5 20 5 20 12Z" fill="currentColor" opacity=".3"/><path d="M4 12C4 5 20 5 20 12ZM9 12l-1 9h8l-1-9" ${S}/>`,
  drop: `<path d="M12 2C9 8 5 12 5 16a7 7 0 0014 0c0-4-4-8-7-14z" fill="currentColor" opacity=".25"/><path d="M12 2C9 8 5 12 5 16a7 7 0 0014 0c0-4-4-8-7-14z" ${S}/>`,
  mesh: `<path d="M4 4h16v16H4zM4 9h16M4 14h16M9 4v16M14 4v16" ${S}/>`,
  gel: `<path d="M5 14c0-5 4-10 7-10s7 5 7 10-3 6-7 6-7-1-7-6z" fill="currentColor" opacity=".25"/><path d="M5 14c0-5 4-10 7-10s7 5 7 10-3 6-7 6-7-1-7-6z" ${S}/>`,
  battery: `<rect x="6" y="5" width="12" height="16" rx="2" ${S}/><path d="M9 3h6M13 8l-3 5h4l-3 5" ${S}/>`,
  chip: `<rect x="6" y="6" width="12" height="12" rx="2" ${S}/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4" ${S}/><rect x="9" y="9" width="6" height="6" fill="currentColor" opacity=".5"/>`,
  wire: `<path d="M3 17c4-10 8 6 12-6 2-5 4-4 6-4M3 20c4-10 8 6 12-6" ${S}/>`,
  fish: `<path d="M3 12s4-6 10-6c4 0 6 3 6 6s-2 6-6 6c-6 0-10-6-10-6z" fill="currentColor" opacity=".2"/><path d="M3 12s4-6 10-6c4 0 6 3 6 6s-2 6-6 6c-6 0-10-6-10-6zm16 0 3-4v8z" ${S}/><circle cx="8.5" cy="10.5" r="1.3" fill="currentColor"/>`,
  water: `<path d="M7 5h10l-1 15H8z" ${S}/><path d="M8 12c2-2 4 2 8 0l-.5 7h-7z" fill="currentColor" opacity=".45"/><path d="M8 2h8" ${S}/>`,
  pack: `<rect x="5" y="5" width="14" height="15" rx="2" ${S}/><path d="M9 5V3h6v2M8 11h8M8 15h5" ${S}/>`,
  medkit: `<rect x="3" y="6" width="18" height="14" rx="3" fill="currentColor" opacity=".2" stroke="currentColor"/><path d="M3 9h18M12 10v6m-3-3h6M8 6V4h8v2" ${S}/>`,
  knife: `<path d="M3 19l6-6 3 3-6 6z" ${S}/><path d="M9 13L20 2c1 6-1 10-8 11z" fill="currentColor" opacity=".25"/><path d="M9 13L20 2c1 6-1 10-8 11z" ${S}/>`,
  scanner: `<rect x="5" y="6" width="14" height="15" rx="3" ${S}/><circle cx="12" cy="12" r="3.5" fill="currentColor" opacity=".35"/><path d="M12 12L19 5M9 3h6" ${S}/>`,
  builder: `<path d="M6 4h12l3 6-4 3-2 8H9l-2-8-4-3z" fill="currentColor" opacity=".2"/><path d="M6 4h12l3 6-4 3-2 8H9l-2-8-4-3zm3 4h6" ${S}/>`,
  seaglide: `<path d="M8 7h8l3 5-3 7H8l-3-7z" ${S}/><circle cx="12" cy="12" r="4" fill="currentColor" opacity=".3" stroke="currentColor"/><path d="M5 10H2m20 0h-3M5 15H2m20 0h-3" ${S}/>`,
  cutter: `<path d="M5 20l4-8 6 2-4 7zM11 12l7-9 4 2-5 9" ${S}/><path d="M18 3l1-2m2 3 2-1" ${S}/>`,
  repair: `<path d="M14 4a5 5 0 00-6 6L3 15l6 6 5-5a5 5 0 006-6l-4 2-3-3z" ${S}/>`,
  beacon: `<path d="M12 2v20M7 22h10M8 10h8l2 8H6z" ${S}/><circle cx="12" cy="6" r="2" fill="currentColor"/><path d="M5 5l-2-2m16 2 2-2" ${S}/>`,
  fins: `<path d="M9 3h5l1 8 5 8-3 3-5-7-5 7-3-3 5-8z" fill="currentColor" opacity=".25"/><path d="M9 3h5l1 8 5 8-3 3-5-7-5 7-3-3 5-8z" ${S}/>`,
  tank: `<rect x="7" y="5" width="10" height="16" rx="5" ${S}/><path d="M10 5V2h4v3m-6 9h8" ${S}/>`,
  rebreather: `<circle cx="12" cy="13" r="7" ${S}/><path d="M9 13h6m-3-3v6M8 6V3h8v3" ${S}/>`,
  suit: `<path d="M8 3h8l3 4-2 5 1 9h-4l-2-6-2 6H6l1-9-2-5z" ${S}/>`,
  rad: `<circle cx="12" cy="12" r="9" ${S}/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 10L9 4h6zm2 4 6 2-3 5zm-4 0-6 2 3 5z" fill="currentColor"/>`,
  submarine: `<path d="M3 13c0-4 5-7 11-7 4 0 7 2 7 5s-3 5-7 5H7c-2 0-4-1-4-3z" fill="currentColor" opacity=".22"/><path d="M3 13c0-4 5-7 11-7 4 0 7 2 7 5s-3 5-7 5H7c-2 0-4-1-4-3zm13-7V3h4v4M5 11l-3-3v10l3-3" ${S}/><circle cx="11" cy="12" r="2.5" ${S}/>`,
  depth: `<path d="M12 2v18m-5-5 5 5 5-5" ${S}/><path d="M4 6h4m-3-3h3m11 9h4m-3-3h3" ${S}/>`,
  radar: `<circle cx="12" cy="12" r="9" ${S}/><circle cx="12" cy="12" r="5" ${S} opacity=".5"/><path d="M12 12l7-6" ${S}/><circle cx="16" cy="9" r="1.5" fill="currentColor"/>`,
  shield: `<path d="M12 2l8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6z" fill="currentColor" opacity=".2"/><path d="M12 2l8 4v6c0 5-4 8-8 10-4-2-8-5-8-10V6z" ${S}/>`,
  health: `<path d="M12 21C7 17 3 13 3 8.5A4.5 4.5 0 0112 6a4.5 4.5 0 019 2.5C21 13 17 17 12 21z" fill="currentColor" opacity=".3"/><path d="M12 21C7 17 3 13 3 8.5A4.5 4.5 0 0112 6a4.5 4.5 0 019 2.5C21 13 17 17 12 21z" ${S}/><path d="M12 8v6m-3-3h6" ${S}/>`,
  food: `<circle cx="12" cy="13" r="7" ${S}/><path d="M12 6V3m-3 7h6" ${S}/>`,
  oxygen: `<circle cx="12" cy="12" r="8" ${S}/><circle cx="9" cy="9" r="2" ${S}/>`,
  temp: `<path d="M10 14V5a2 2 0 014 0v9a4 4 0 11-4 0z" ${S}/><circle cx="12" cy="18" r="2" fill="currentColor"/>`,
  pda: `<rect x="5" y="2" width="14" height="20" rx="2" ${S}/><path d="M8 6h8M8 10h5M8 14h8" ${S}/>`,
  lock: `<rect x="5" y="10" width="14" height="11" rx="2" ${S}/><path d="M8 10V7a4 4 0 018 0v3" ${S}/>`,
};

export function iconSvg(icon, cls = '') {
  return `<svg class="ui-icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[icon] || PATHS.ingot}</svg>`;
}

export function logoSvg() {
  return `<svg viewBox="0 0 120 120" class="logo-svg" aria-hidden="true">
    <defs><linearGradient id="lg1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7ef9ff"/><stop offset="1" stop-color="#167c9b"/></linearGradient></defs>
    <circle cx="60" cy="60" r="52" fill="none" stroke="url(#lg1)" stroke-width="2" stroke-dasharray="180 40" opacity=".75"/>
    <circle cx="60" cy="60" r="42" fill="#062d3c" fill-opacity=".45" stroke="#4fe8f5" stroke-opacity=".45"/>
    <path d="M60 20 L96 88 H78 L70 73 H48 L40 88 H24 Z M53 60 H66 L60 47 Z" fill="url(#lg1)"/>
    <path d="M20 94 Q40 86 60 94 T100 94" fill="none" stroke="#7ef9ff" stroke-width="2.5" opacity=".85"/>
  </svg>`;
}

export function creatureArt(icon, color = '#67efff') {
  const arts = {
    peeper: `<ellipse cx="110" cy="80" rx="52" ry="38" fill="${color}" fill-opacity=".24" stroke="${color}" stroke-width="2"/><path d="M156 80l36-24v48z" fill="${color}" fill-opacity=".3" stroke="${color}"/><circle cx="82" cy="72" r="17" fill="#041b26" stroke="${color}" stroke-width="3"/><circle cx="82" cy="72" r="7" fill="${color}"/><path d="M96 105q18 12 36-4" fill="none" stroke="${color}" opacity=".6"/>`,
    bladderfish: `<ellipse cx="100" cy="76" rx="34" ry="42" fill="${color}" fill-opacity=".25" stroke="${color}" stroke-width="2"/><path d="M132 76l34-18v36zM100 34l-8-20 20 20" fill="${color}" fill-opacity=".25" stroke="${color}"/><circle cx="86" cy="70" r="9" fill="#041b26"/><path d="M76 108q-8 18 6 24m14-24q8 18-6 24" fill="none" stroke="${color}"/>`,
    stalker: `<path d="M20 86 Q70 48 140 62 L182 74 L150 86 L184 94 Q130 110 64 98 Z" fill="${color}" fill-opacity=".2" stroke="${color}" stroke-width="2"/><path d="M96 62l24-24 12 27M110 98l22 18-34-8M38 88l-24-18 8 30" fill="${color}" fill-opacity=".3" stroke="${color}"/><circle cx="152" cy="73" r="4" fill="${color}"/><path d="M164 82l5 5 4-5 5 4" stroke="#fff" fill="none"/>`,
    jellyfish: `<path d="M50 86 C50 26 170 26 170 86 Q135 72 110 86 Q82 72 50 86Z" fill="${color}" fill-opacity=".28" stroke="${color}" stroke-width="2"/><g stroke="${color}" fill="none" opacity=".8"><path d="M72 86q-12 34 6 56t-6 40"/><path d="M96 86q10 28-4 56t8 38"/><path d="M122 86q-8 34 8 62t-4 34"/><path d="M146 86q12 30-6 58t6 34"/></g><circle cx="110" cy="58" r="18" fill="${color}" fill-opacity=".2"/>`,
    gasopod: `<ellipse cx="100" cy="96" rx="46" ry="22" fill="${color}" fill-opacity=".25" stroke="${color}" stroke-width="2"/><circle cx="66" cy="52" r="26" fill="${color}" fill-opacity=".2" stroke="${color}" stroke-width="2"/><circle cx="134" cy="52" r="26" fill="${color}" fill-opacity=".2" stroke="${color}" stroke-width="2"/><circle cx="100" cy="38" r="24" fill="${color}" fill-opacity=".3" stroke="${color}" stroke-width="2"/><circle cx="130" cy="94" r="5" fill="${color}"/>`,
    reefback: `<ellipse cx="110" cy="88" rx="84" ry="40" fill="${color}" fill-opacity=".22" stroke="${color}" stroke-width="2"/><path d="M40 72q70-56 140 0" fill="none" stroke="${color}" stroke-width="5"/><path d="M52 110l-36 28 52-12m102-16 36 28-52-12" fill="${color}" fill-opacity=".2" stroke="${color}"/><g fill="${color}"><circle cx="76" cy="56" r="5"/><circle cx="106" cy="44" r="6"/><circle cx="138" cy="54" r="5"/><circle cx="120" cy="70" r="4"/></g>`,
    leviathan: `<path d="M16 104 C50 60 86 122 124 78 S172 52 198 68 L186 78 200 88 Q166 98 142 90 C110 128 58 96 28 118 Z" fill="${color}" fill-opacity=".2" stroke="${color}" stroke-width="2"/><path d="M44 96l-12-24 28 18m52 10 14 22-28-18" fill="${color}" fill-opacity=".3" stroke="${color}"/><circle cx="184" cy="72" r="4" fill="#fff"/><path d="M42 92q40 18 80-2t60-8" stroke="${color}" stroke-width="2" fill="none" stroke-dasharray="4 5"/>`,
    kelp: `<path d="M104 170 C70 120 140 96 96 42 S120 18 112 10" stroke="${color}" stroke-width="6" fill="none"/><path d="M106 138q-44-4-48-36 36 0 48 36zm-2-42q44-8 44-40-34 4-44 40z" fill="${color}" fill-opacity=".3" stroke="${color}"/>`,
    coral: `<g fill="${color}" fill-opacity=".3" stroke="${color}" stroke-width="2"><path d="M62 160V72h20v88z"/><ellipse cx="72" cy="72" rx="10" ry="4" fill="#062635"/><path d="M96 160V40h22v120z"/><ellipse cx="107" cy="40" rx="11" ry="4" fill="#062635"/><path d="M132 160V86h20v74z"/><ellipse cx="142" cy="86" rx="10" ry="4" fill="#062635"/></g>`,
    mushroom: `<path d="M92 168l8-68h20l10 68z" fill="${color}" fill-opacity=".2" stroke="${color}"/><path d="M24 100 C30 24 190 24 196 100 Q110 122 24 100Z" fill="${color}" fill-opacity=".3" stroke="${color}" stroke-width="2"/><g fill="${color}"><circle cx="70" cy="70" r="5"/><circle cx="110" cy="54" r="7"/><circle cx="150" cy="74" r="5"/></g>`,
    fragment: `<path d="M34 130l30-70 68-12 50 44-24 64-78 10z" fill="${color}" fill-opacity=".18" stroke="${color}" stroke-width="2" stroke-dasharray="8 4"/><circle cx="112" cy="100" r="28" fill="none" stroke="${color}" stroke-width="4"/><path d="M70 118l84-22" stroke="${color}"/>`,
    databox: `<rect x="44" y="62" width="132" height="88" rx="10" fill="${color}" fill-opacity=".18" stroke="${color}" stroke-width="2.5"/><path d="M44 92h132M96 92v20h28V92" fill="none" stroke="${color}" stroke-width="3"/><circle cx="110" cy="126" r="8" fill="${color}"/>`,
    alien: `<path d="M60 168L74 34l36 24 36-24 14 134z" fill="${color}" fill-opacity=".15" stroke="${color}" stroke-width="2"/><circle cx="110" cy="96" r="30" fill="none" stroke="${color}" stroke-width="3"/><circle cx="110" cy="96" r="12" fill="${color}"/><path d="M110 52v-22m0 132v-18M64 96H44m132 0h-20" stroke="${color}"/>`,
  };
  return `<svg viewBox="0 0 220 180" class="creature-art"><defs><radialGradient id="glow_${icon}"><stop offset="0" stop-color="${color}" stop-opacity=".28"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient></defs><ellipse cx="110" cy="90" rx="105" ry="82" fill="url(#glow_${icon})"/><g opacity=".18" stroke="${color}" stroke-width="1"><path d="M10 40h200M10 80h200M10 120h200M10 160h200"/></g>${arts[icon] || arts.fragment}</svg>`;
}
