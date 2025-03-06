#!/usr/bin/env node
/**
 * 提交前自检：扫描仓库中可能泄露的凭证。
 * 用法：node scripts/check-secrets.js
 * 命中任一规则即退出码 1，适合接入 CI 或 pre-commit。
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const IGNORE_DIRS = new Set(['node_modules', 'miniprogram_npm', '.git', '.idea'])

const RULES = [
  // 云环境 ID 形如 <前缀>-<16 位含数字的随机串>，要求后缀含数字以避免误报普通英文词组
  { name: '微信云环境 ID', re: /\b[a-z][a-z0-9]{2,}-(?=[0-9a-z]*\d)[0-9a-z]{12,20}\b/g },
  { name: '云开发密钥', re: /(secretId|secretKey|SECRET_ID|SECRET_KEY)\s*[:=]\s*['"][^'"]{8,}/gi },
  { name: '私钥文件', re: /-----BEGIN (RSA |EC )?PRIVATE KEY-----/g },
  { name: 'AccessToken', re: /(access_token|accessToken)\s*[:=]\s*['"][A-Za-z0-9_-]{20,}/g },
  { name: 'GitHub Token', re: /gh[pousr]_[A-Za-z0-9]{30,}/g }
]

// 白名单：这些内容属于公开信息或示例，无需拦截
const ALLOW = [/touristappid/, /ENV_ID\s*=\s*''/]

const findings = []

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORE_DIRS.has(entry.name)) continue
      walk(path.join(dir, entry.name))
      continue
    }
    // 第三方依赖锁文件与本脚本自身不参与扫描
    if (entry.name === 'package-lock.json' || entry.name === 'check-secrets.js') continue

    const ext = path.extname(entry.name)
    if (!['.js', '.json', '.wxml', '.wxss', '.md', '.sh', '.yml'].includes(ext)) continue

    const file = path.join(dir, entry.name)
    const lines = fs.readFileSync(file, 'utf8').split('\n')
    lines.forEach((line, i) => {
      for (const rule of RULES) {
        if (ALLOW.some((re) => re.test(line))) continue
        const match = line.match(rule.re)
        if (match) {
          findings.push({
            file: path.relative(ROOT, file),
            line: i + 1,
            rule: rule.name,
            sample: match[0].slice(0, 40)
          })
        }
      }
    })
  }
}

walk(ROOT)

if (findings.length === 0) {
  console.log('✅ 未发现疑似凭证')
  process.exit(0)
}

console.error(`❌ 发现 ${findings.length} 处疑似凭证：`)
for (const f of findings) {
  console.error(`  ${f.file}:${f.line}  [${f.rule}]  ${f.sample}`)
}
process.exit(1)
