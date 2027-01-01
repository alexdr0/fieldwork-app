/* Draws the iPhone launch screens, so the app opens without a white flash. Run: node scripts/launch.mjs */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
const SIZES = [[375, 667, 2], [414, 896, 2], [375, 812, 3], [390, 844, 3], [393, 852, 3], [402, 874, 3], [414, 896, 3], [420, 912, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3]]
mkdirSync('public/launch', { recursive: true })
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] }), icon = readFileSync('public/icon-512.png').toString('base64'), links = []
for (const [w, h, r] of SIZES) {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: r })
  for (const [mode, bg] of [['light', '#ffffff'], ['dark', '#121212']]) {
    await p.setContent(`<body style="margin:0;height:100vh;display:grid;place-items:center;background:${bg}"><img width="112" style="border-radius:26px" src="data:image/png;base64,${icon}">`)
    const f = `launch/${w}x${h}@${r}-${mode}.png`; await p.screenshot({ path: `public/${f}` })
    links.push(`<link rel="apple-touch-startup-image" media="screen and (device-width:${w}px) and (device-height:${h}px) and (-webkit-device-pixel-ratio:${r}) and (orientation:portrait) and (prefers-color-scheme:${mode})" href="/${f}">`)
  }
  await p.close()
}
await b.close()
writeFileSync('index.html', readFileSync('index.html', 'utf8').replace(/<link rel="apple-touch-startup-image".*\n/g, '').replace('</head>', links.join('\n') + '\n</head>'))
