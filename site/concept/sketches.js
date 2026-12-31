// Flat sketches of each camera stop. Layout and motion only, not the final look.
const C = { cyan: '#3bc4d6', green: '#4cc38a', amber: '#f2b441', red: '#e5686d', grey: '#56656a', road: '#1b2529', ink: '#e9eeec' }

const rect = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${fill}" ${extra}/>`
const text = (x, y, s, fill = C.grey, size = 13) => `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-family="Inter, sans-serif" text-anchor="middle">${s}</text>`
const road = (d, w = 34) => `<path d="${d}" fill="none" stroke="${C.road}" stroke-width="${w}"/><path class="flow" d="${d}" fill="none" stroke="${C.cyan}" stroke-width="2"/>`

// An extruded truck: top and side faces give it volume.
const truck = (x, y, color, angle = 0, s = 1) => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})">
  <path d="M-30 -12l8 -8h44l-8 8z" fill="${color}" opacity=".55"/><path d="M14 -12l8 -8v18l-8 8z" fill="${color}" opacity=".35"/>
  ${rect(-30, -12, 44, 18, color)}${rect(17, -6, 14, 12, C.ink)}
  <circle cx="-19" cy="8" r="5" fill="#000" stroke="${C.grey}"/><circle cx="22" cy="8" r="5" fill="#000" stroke="${C.grey}"/></g>`

// The logo mark from build/icon.svg, with a fake extrusion.
const MARK = 'M2.5 5H29.5V9H12.4C13 10 14 14 15.5 14H25.5V18H15.5L14.5 17.9C15 21 15.5 23 16.5 23H21.5V27H16.5C9 27 11 9 7 9H2.5Z'
const mark = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">
  ${[5, 4, 3, 2, 1].map((i) => `<path transform="translate(${i * 0.45} ${i * 0.45})" d="${MARK}" fill="#176c78"/>`).join('')}
  <path d="${MARK}" fill="${C.cyan}"/></g>`

const chaos = (list) => list.map(([x, y, c, a]) => truck(x, y, c, a, 0.8)).join('')
const lanes = (x0, ys, x1) => ys.map((y) => road(`M${x0} ${ys[0]}C${x0 + 70} ${ys[0]} ${x0 + 40} ${y} ${x0 + 130} ${y}H${x1}`, 30)).join('')

export const SKETCHES = [
  // 1 hero
  chaos([[70, 90, C.red, 28], [130, 190, C.grey, -37], [60, 270, C.amber, 14], [190, 110, C.grey, 71], [180, 300, C.red, -18], [110, 340, C.grey, 40]]) +
    lanes(400, [120, 220, 320], 720) + mark(250, 80, 7) + truck(600, 120, C.green) + truck(650, 220, C.green) + truck(570, 320, C.green) +
    text(120, 390, 'UNSTRUCTURED') + text(600, 390, 'STRUCTURED'),
  // 2 gridlock
  chaos([[210, 150, C.red, 25], [260, 190, C.grey, -40], [330, 160, C.amber, 75], [390, 220, C.grey, 12], [300, 250, C.red, -68], [440, 170, C.grey, 48], [370, 290, C.amber, -15], [240, 290, C.grey, 102], [470, 260, C.red, -33]]) +
    text(215, 80, '"which tab was that?"', C.ink, 16) + text(540, 110, '"did it ask me something?"', C.ink, 16) + text(540, 350, '"who changed 40 files?"', C.ink, 16),
  // 3 through the mark
  road('M0 90H230', 44) + lanes(330, [90, 210, 330], 720) + mark(150, 50, 9) + truck(70, 90, C.cyan) + truck(580, 90, C.green) + truck(640, 210, C.green) + truck(520, 330, C.green) +
    text(640, 62, 'feature-auth') + text(640, 182, 'fix-billing') + text(640, 302, 'chore-deps'),
  // 4 control tower
  [130, 230, 330].map((y) => road(`M0 ${y}H720`, 56)).join('') + rect(428, 50, 12, 330, C.grey) +
    [[130, C.green], [230, C.amber], [330, C.green]].map(([y, c]) => `<circle cx="434" cy="${y - 40}" r="14" fill="${c}"/><circle cx="434" cy="${y - 40}" r="24" fill="${c}" opacity=".18"/>`).join('') +
    rect(396, 210, 10, 46, C.amber) + truck(560, 130, C.green) + truck(350, 230, C.amber, 0, 1.3) + truck(200, 330, C.green) +
    rect(250, 148, 190, 40, '#000', `stroke="${C.amber}"`) + text(345, 173, 'needs input · press ⌘J', C.amber),
  // 5 cargo inspection
  road('M0 320H720', 60) + truck(150, 300, C.cyan, 0, 3) +
    [[300, 250, C.red], [352, 250, C.red], [430, 190, C.green], [482, 165, C.green], [534, 140, C.green], [586, 190, C.green]].map(([x, y, c]) => rect(x, y, 42, 42, c, 'opacity=".9"') + `<path d="M${x} ${y}l9 -9h42l-9 9zM${x + 42} ${y}l9 -9v42l-9 9z" fill="${c}" opacity=".45"/>`).join('') +
    text(345, 230, '− removed', C.red) + text(535, 115, '+ added', C.green) + text(360, 70, 'the container opens: this is what changed', C.ink, 16),
  // 6 walled island
  `<ellipse cx="360" cy="245" rx="300" ry="125" fill="#11181b" stroke="${C.cyan}" stroke-width="2"/><ellipse cx="360" cy="205" rx="300" ry="125" fill="none" stroke="${C.cyan}" opacity=".25"/>` +
    [-300, -150, 0, 150, 300].map((d) => `<path d="M${360 + d} ${d === 0 ? 120 : Math.abs(d) === 300 ? 245 : 137}v-${d === 0 ? 40 : 40}" stroke="${C.cyan}" opacity=".4"/>`).join('') +
    lanes(190, [200, 250, 300], 520) + mark(120, 170, 3.4) + truck(410, 200, C.green, 0, 0.7) + truck(470, 250, C.green, 0, 0.7) + truck(390, 300, C.green, 0, 0.7) +
    text(360, 60, 'your Mac · nothing crosses the edge', C.ink, 16),
  // 7 top view
  mark(232, 40, 8) + rect(285, 310, 150, 44, C.cyan) + text(360, 338, 'Download', '#07090b', 15) + text(360, 385, 'the roads resolve into the logo', C.grey),
]
