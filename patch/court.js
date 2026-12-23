// 半場照實際尺寸畫，單位是公尺：寬 6.1、深 6.7，線寬 4 公分，球網在上方。
const PAD = .45, WIDE = 6.1 + PAD * 2, TALL = 6.7 + PAD * 2, CENTER = [3.05, 3.6]
// 文字放在各區正中間，避開界線
const SPOTS = [[1.55, 1], [4.55, 1], [1.55, 3.6], [4.55, 3.6], [1.55, 5.3], [4.55, 5.3]]

export function courtUI({ jsx, jsxs }, names) {
  return function Court({ selected, onSelect, values = {} }) {
    const to = SPOTS[names.indexOf(selected)]
    return jsxs('div', { className: 'court', children: [
      jsxs('svg', { viewBox: [-PAD, -PAD, WIDE, TALL].join(' '), 'aria-hidden': 'true', children: [
        jsx('path', { className: 'lines', d: 'M0 0V6.7H6.1V0 M.46 0V6.7 M5.64 0V6.7 M0 1.98H6.1 M0 5.94H6.1 M3.05 1.98V6.7' }),
        jsx('path', { className: 'net', d: 'M-.15 0H6.25' }),
        to && jsx('path', { className: 'route', d: 'M' + CENTER + 'L' + to }),
        jsx('circle', { className: 'base', cx: CENTER[0], cy: CENTER[1], r: .16 }),
      ] }),
      names.map((name, i) => {
        const time = values[name]?.median
        const props = {
          className: 'point' + (selected === name ? ' selected' : ''),
          style: { left: (SPOTS[i][0] + PAD) / WIDE * 100 + '%', top: (SPOTS[i][1] + PAD) / TALL * 100 + '%' },
          children: [name, time != null && jsxs('b', { children: [time.toFixed(2), ' 秒'] }, 'time')],
        }
        return onSelect ? jsxs('button', { ...props, 'aria-pressed': selected === name, onClick: () => onSelect(name) }, name) : jsxs('span', props, name)
      }),
    ] })
  }
}
