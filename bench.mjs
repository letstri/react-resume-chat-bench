import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { chromium } from 'playwright-core'

// node bench.mjs [name=path/to/react/build/node_modules ...]
const variants = [['react', ''], ...process.argv.slice(2).map((arg) => arg.split(/=(.*)/s).slice(0, 2))]
const rounds = Number(process.env.ROUNDS ?? 5)
const root = import.meta.dirname
const types = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript' }

for (const [name, dir] of variants) {
  execFileSync(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'error'], {
    cwd: root,
    env: { ...process.env, OUT_DIR: `dist-${name}`, REACT_DIR: dir },
    stdio: 'inherit',
  })
}

const browser = await chromium.launch(
  process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }
)
const open = async (name) => {
  const context = await browser.newContext({ viewport: { height: 900, width: 1440 } })
  await context.route('**/*', (route) => {
    const file = path.join(root, `dist-${name}`, new URL(route.request().url()).pathname)
    return fs.existsSync(file)
      ? route.fulfill({ body: fs.readFileSync(file), contentType: types[path.extname(file)] ?? 'application/octet-stream' })
      : route.abort()
  })
  const page = await context.newPage()
  page.on('pageerror', (error) => console.error(name, error.message))
  await page.goto('http://localhost:4999/index.html')
  await page.waitForFunction(() => window.bench)
  return { cdp: await context.newCDPSession(page), context, page }
}

const scenarios = [
  ['open, 40 turns', 'open', { turns: 40 }],
  ['open, 40 turns, click every 50 ms', 'open', { every: 50, turns: 40 }],
  ['switch while streaming, 5 turns', 'switch', { turns: 5 }],
  ['switch while streaming, 20 turns', 'switch', { turns: 20 }],
  ['switch while streaming, 40 turns', 'switch', { turns: 40 }],
  ['switch while streaming, 40 turns, each chunk costs 40 ms', 'switch', { cost: 40, turns: 40 }],
]
const results = {}
const add = (row, name, value) => ((results[row] ??= {})[name] ??= []).push(value)

for (const rate of [1, 4]) {
  for (let round = 0; round < rounds; round++) {
    for (const [name] of round % 2 ? variants.toReversed() : variants) {
      const { cdp, context, page } = await open(name)
      await page.evaluate(() => window.bench.open({ turns: 6 }))
      await page.evaluate(() => window.bench.close())
      await cdp.send('Emulation.setCPUThrottlingRate', { rate })
      for (const [label, method, options] of scenarios) {
        add(`${rate}x ${label}`, name, await page.evaluate(([m, o]) => window.bench[m](o), [method, options]))
        await page.waitForTimeout(rate * 300)
        await page.evaluate(() => window.bench.close())
      }
      await context.close()
    }
  }
}

const median = (values) => values.toSorted((a, b) => a - b)[values.length >> 1]
for (const [row, byName] of Object.entries(results)) {
  console.log(`\n${row}`)
  for (const [name, runs] of Object.entries(byName)) {
    const pick = (key) => Math.round(median(runs.map((run) => run[key] ?? 0)))
    console.log(
      `  ${name.padEnd(10)} ${String(pick('total')).padStart(5)} ms  last message rendered at ${String(pick('lastRender')).padStart(5)} ms  ${pick('renders')} renders of ${pick('messages')} messages  ${pick('chunks')} chunks`
    )
  }
}

console.log('\nJS heap after GC')
for (const [name] of variants) {
  const { cdp, context, page } = await open(name)
  const heap = async () => {
    await page.waitForTimeout(500)
    for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage')
    return ((await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576).toFixed(2)
  }
  await page.evaluate(() => window.bench.stream({ turns: 40, updates: 0 }))
  const before = await heap()
  await page.evaluate(() => window.bench.stream({ turns: 40, updates: 200 }))
  console.log(`  ${name.padEnd(10)} opened ${before} MB, after 200 chunks ${await heap()} MB`)
  await context.close()
}
await browser.close()
