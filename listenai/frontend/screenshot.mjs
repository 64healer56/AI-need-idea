import { chromium } from 'playwright'
import fs from 'fs'

const OUT = 'E:/WorkBuddy输出/ListenAI/screenshots'
fs.mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch()

// 桌面端截图
const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const errors = []
desktop.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
desktop.on('pageerror', (e) => errors.push(String(e)))

const pages = [
  { path: '/', name: 'home' },
  { path: '/record', name: 'record' },
  { path: '/learn', name: 'learn' },
  { path: '/history', name: 'history' },
  { path: '/profile', name: 'profile' },
]

for (const p of pages) {
  await desktop.goto(`http://127.0.0.1:8000${p.path}`, { waitUntil: 'networkidle' })
  await desktop.waitForTimeout(1200)
  await desktop.screenshot({ path: `${OUT}/desktop-${p.name}.png`, fullPage: true })
  console.log(`✅ 桌面截图: ${p.name}`)
}

// 移动端截图（首页 + 录音）
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 })
for (const p of pages.slice(0, 2)) {
  await mobile.goto(`http://127.0.0.1:8000${p.path}`, { waitUntil: 'networkidle' })
  await mobile.waitForTimeout(1200)
  await mobile.screenshot({ path: `${OUT}/mobile-${p.name}.png`, fullPage: true })
  console.log(`✅ 移动端截图: ${p.name}`)
}

console.log(`\n控制台错误数: ${errors.length}`)
errors.slice(0, 10).forEach((e) => console.log(`  ERROR: ${e}`))

await browser.close()
console.log('\n截图完成，保存到:', OUT)
