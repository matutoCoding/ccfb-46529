/**
 * 内置图案的 SVG 原文，供预设库与种子客户方案共用。
 * 元素 id：竹 stems/nodes/leaves，荷 leaf/stem/petals/seedpod，
 * 梅 branches/blossoms，格 frame/grid/motifs。
 */

export const BAMBOO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400" width="200" height="400">
  <g id="stems" stroke="#000" stroke-width="10" fill="none">
    <path d="M60 390 L60 20"/><path d="M120 390 L120 40"/><path d="M165 390 L165 90"/>
  </g>
  <g id="nodes" stroke="#000" stroke-width="3">
    <line x1="52" y1="120" x2="68" y2="120"/><line x1="52" y1="220" x2="68" y2="220"/>
    <line x1="112" y1="150" x2="128" y2="150"/><line x1="112" y1="260" x2="128" y2="260"/>
    <line x1="157" y1="180" x2="173" y2="180"/>
  </g>
  <g id="leaves" fill="#000">
    <ellipse cx="60" cy="60" rx="26" ry="8" transform="rotate(-30 60 60)"/>
    <ellipse cx="95" cy="110" rx="24" ry="7" transform="rotate(25 95 110)"/>
    <ellipse cx="120" cy="80" rx="28" ry="8" transform="rotate(-20 120 80)"/>
    <ellipse cx="150" cy="140" rx="22" ry="7" transform="rotate(35 150 140)"/>
    <ellipse cx="165" cy="120" rx="24" ry="7" transform="rotate(-15 165 120)"/>
    <ellipse cx="70" cy="200" rx="22" ry="7" transform="rotate(40 70 200)"/>
  </g>
</svg>`;

export const LOTUS = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400" width="200" height="400">
  <g id="leaf" fill="#000">
    <ellipse cx="100" cy="300" rx="80" ry="26"/>
    <path d="M100 300 L40 292 M100 300 L160 292 M100 300 L70 318 M100 300 L130 318" stroke="#fff" stroke-width="2"/>
  </g>
  <g id="stem" stroke="#000" stroke-width="7" fill="none">
    <path d="M100 300 L100 150"/>
  </g>
  <g id="petals" fill="#000">
    <ellipse cx="100" cy="120" rx="20" ry="42"/>
    <ellipse cx="74" cy="135" rx="17" ry="36" transform="rotate(-32 74 135)"/>
    <ellipse cx="126" cy="135" rx="17" ry="36" transform="rotate(32 126 135)"/>
    <ellipse cx="58" cy="158" rx="14" ry="28" transform="rotate(-55 58 158)"/>
    <ellipse cx="142" cy="158" rx="14" ry="28" transform="rotate(55 142 158)"/>
  </g>
  <g id="seedpod" fill="#000">
    <ellipse cx="100" cy="150" rx="14" ry="10"/>
  </g>
</svg>`;

function flower(cx: number, cy: number, r: number): string {
  const petals = [0, 72, 144, 216, 288]
    .map((a) => {
      const rad = (a * Math.PI) / 180;
      return `<circle cx="${cx + Math.cos(rad) * r}" cy="${cy + Math.sin(rad) * r}" r="${r * 0.72}"/>`;
    })
    .join('');
  return `<g>${petals}<circle cx="${cx}" cy="${cy}" r="${r * 0.4}"/></g>`;
}

export const PLUM = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400" width="200" height="400">
  <g id="branches" stroke="#000" stroke-width="9" fill="none" stroke-linecap="round">
    <path d="M30 390 C70 300 50 220 90 140 C110 100 100 60 130 20"/>
    <path d="M70 260 C110 240 140 210 170 170" stroke-width="6"/>
    <path d="M85 160 C60 130 45 100 40 60" stroke-width="5"/>
  </g>
  <g id="blossoms" fill="#000">
    ${[
      [130, 30], [95, 130], [60, 95], [150, 200], [170, 165], [75, 250], [110, 225], [45, 70], [120, 90],
    ]
      .map(([cx, cy]) => flower(cx, cy, 11))
      .join('')}
  </g>
</svg>`;

export const LATTICE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 400" width="200" height="400">
  <g id="frame" stroke="#000" stroke-width="12" fill="none">
    <rect x="14" y="14" width="172" height="372"/>
  </g>
  <g id="grid" stroke="#000" stroke-width="5" fill="none">
    <line x1="100" y1="14" x2="100" y2="386"/>
    <line x1="14" y1="100" x2="186" y2="100"/>
    <line x1="14" y1="200" x2="186" y2="200"/>
    <line x1="14" y1="300" x2="186" y2="300"/>
  </g>
  <g id="motifs" fill="none" stroke="#000" stroke-width="4">
    <circle cx="57" cy="150" r="22"/><circle cx="143" cy="150" r="22"/>
    <circle cx="57" cy="250" r="22"/><circle cx="143" cy="250" r="22"/>
    <rect x="38" y="322" width="38" height="38"/><rect x="124" y="322" width="38" height="38"/>
    <rect x="38" y="40" width="38" height="38"/><rect x="124" y="40" width="38" height="38"/>
  </g>
</svg>`;
