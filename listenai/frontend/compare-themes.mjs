/** 截取冷色电影版 vs 暖色东方版对比图 */
import { chromium } from 'playwright'

const OUT = 'E:/WorkBuddy输出/ListenAI/screenshots'
const BASE = 'http://127.0.0.1:8000'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

for (const theme of ['cinematic', 'warm']) {
  // 通过 localStorage 设定主题后刷新
  await page.goto(BASE, { waitUntil: 'domcontentloaded' })
  await page.evaluate((t) => localStorage.setItem('listenai_theme', t), theme)
  await page.reload({ waitUntil: 'networkidle' })

  for (const [name, path] of [['home', '/'], ['record', '/record'], ['learn', '/learn']]) {
    await page.goto(BASE + path, { waitUntil: 'networkidle' })
    await page.waitForTimeout(900)
    await page.screenshot({ path: `${OUT}/${theme}-${name}.png`, fullPage: false })
    console.log(`截图: ${theme}-${name}.png`)
  }
}

// 验证主题变量确实切换了（分别显式设置后读取）
await page.goto(BASE, { waitUntil: 'domcontentloaded' })
await page.evaluate(() => localStorage.setItem('listenai_theme', 'cinematic'))
await page.reload({ waitUntil: 'networkidle' })
const cinematicBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)

await page.evaluate(() => localStorage.setItem('listenai_theme', 'warm'))
await page.reload({ waitUntil: 'networkidle' })
const warmBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)

console.log(`冷色背景: ${cinematicBg}`)
console.log(`暖色背景: ${warmBg}`)
console.log(`主题切换生效: ${cinematicBg !== warmBg ? '是' : '否'}`)
console.log(`页面错误: ${errors.length}`)

await browser.close()
