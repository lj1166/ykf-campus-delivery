#!/usr/bin/env node
/**
 * 统计仓库规模，输出可直接贴进 README 的表格。
 * 用法：node scripts/stats.js
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const IGNORE_DIRS = new Set(['node_modules', 'miniprogram_npm', '.git', '.idea', 'screenshots'])
const COUNT_EXT = new Set(['.js', '.wxml', '.wxss'])
const SKIP_FILES = new Set(['package-lock.json'])

const areas = {
  '用户端 (miniprogram/pages)': 'miniprogram/pages',
  '商家端 (miniprogram/admin)': 'miniprogram/admin',
  '个人中心分包 (miniprogram/me)': 'miniprogram/me',
  '云函数 (cloudfunctions)': 'cloudfunctions'
}

function walk(dir, acc) {
  if (!fs.existsSync(dir)) return acc
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name)) continue
      walk(path.join(dir, entry.name), acc)
    } else {
      if (SKIP_FILES.has(entry.name)) continue
      const file = path.join(dir, entry.name)
      const { size } = fs.statSync(file)
      acc.files += 1
      acc.bytes += size
      if (COUNT_EXT.has(path.extname(entry.name))) {
        acc.lines += fs.readFileSync(file, 'utf8').split('\n').length
      }
    }
  }
  return acc
}

const rows = []
for (const [label, rel] of Object.entries(areas)) {
  const acc = walk(path.join(ROOT, rel), { files: 0, lines: 0, bytes: 0 })
  rows.push([label, acc.files, acc.lines, (acc.bytes / 1024).toFixed(1) + ' KB'])
}

const total = rows.reduce(
  (a, r) => ({ files: a.files + r[1], lines: a.lines + r[2] }),
  { files: 0, lines: 0 }
)

console.log('| 模块 | 文件数 | 代码行数 | 体积 |')
console.log('| --- | --- | --- | --- |')
rows.forEach((r) => console.log(`| ${r[0]} | ${r[1]} | ${r[2]} | ${r[3]} |`))
console.log(`| **合计** | **${total.files}** | **${total.lines}** | - |`)

// ---- 小程序包体积（主包 / 分包），对应 README 的量化指标 ----
// 注意：这里要包含 miniprogram_npm（构建后会被打进主包），所以单独走一遍遍历
function packageBytes(relPath, seen = new Set()) {
  const dir = path.join(ROOT, relPath)
  if (!fs.existsSync(dir) || seen.has(dir)) return 0
  seen.add(dir)
  let bytes = 0
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue
    const p = path.join(dir, entry.name)
    if (entry.isDirectory()) bytes += packageBytes(path.relative(ROOT, p), seen)
    else bytes += fs.statSync(p).size
  }
  return bytes
}

const kb = (v) => (v / 1024).toFixed(1) + ' KB'
const mb = (v) => (v / 1024 / 1024).toFixed(2) + ' MB'

const npmBytes = packageBytes('miniprogram/miniprogram_npm')
const adminBytes = packageBytes('miniprogram/admin')
const meBytes = packageBytes('miniprogram/me')
const srcBytes = packageBytes('miniprogram') - npmBytes
const mainBytes = srcBytes - adminBytes - meBytes

console.log('')
console.log('| 包 | 体积 |')
console.log('| --- | --- |')
console.log(`| 主包（业务源码） | ${kb(mainBytes)} |`)
if (npmBytes > 0) {
  console.log(`| 主包（含 Vant 构建产物 ${kb(npmBytes)}） | ${mb(mainBytes + npmBytes)} |`)
}
console.log(`| 商家端分包 admin | ${kb(adminBytes)} |`)
console.log(`| 个人中心分包 me | ${kb(meBytes)} |`)
console.log(`| **全包合计** | **${mb(srcBytes + npmBytes)}** |`)

if (npmBytes === 0) {
  console.log('\n提示：当前未构建 npm 产物，上表不含 Vant 组件体积。')
  console.log('执行 `cd miniprogram && npm install`，并在开发者工具中「构建 npm」后可得到完整包体积。')
}
