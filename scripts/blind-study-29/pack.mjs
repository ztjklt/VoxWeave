import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { zipSync } from 'fflate'
import { formalEntry } from './formal.mjs'
import { starterPack } from './kit.mjs'
import '../blind-study/core.js'
import './rules.js'
import './condition.js'
const root = dirname(fileURLToPath(import.meta.url)),
  old = resolve(root, '../blind-study')
if (!process.argv[2]) throw Error('请在项目外指定新输出目录。')
const out = resolve(process.argv[2])
if (existsSync(out) || out.startsWith(resolve(root, '../..') + '/'))
  throw Error('请指定项目外尚未存在的目录，以免覆盖旧轮。')
mkdirSync(out, { recursive: true })
const target = '织语现场观察',
  items = {},
  destination = join(out, target)
const put = (name, content) => {
  const file = join(destination, name)
  mkdirSync(dirname(file), { recursive: true })
  const data = Buffer.isBuffer(content) || content instanceof Uint8Array ? content : Buffer.from(content)
  writeFileSync(file, data, { flag: 'wx' })
  items[target + '/' + name] = data
}
const json = (name, v) => put(name, JSON.stringify(v, null, 2) + '\n')
for (const f of ['index.html', 'study.css', 'manifest.json', 'observations.json', 'core.js'])
  put('blind-study/' + f, readFileSync(join(old, f)))
put('blind-study/app.js', formalEntry(readFileSync(join(old, 'app.js'), 'utf8')))
for (const f of [
  'index.html',
  'panel.css',
  'rules.js',
  'condition.js',
  'report.js',
  'panel.js',
  'sessions.js',
  'check.mjs',
  'README.md',
])
  put('blind-study-29/' + f, readFileSync(join(root, f)))
put('开始前请读.txt', readFileSync(join(root, 'README.md')))
const manual = readFileSync(join(old, 'README.md'), 'utf8')
put(
  'blind-study/字段与流程.txt',
  manual.slice(manual.indexOf('## 正式试验如何开始'), manual.indexOf('## 故障处理')),
)
const F = globalThis.FieldStudy
for (const [group, label] of Object.entries(F.groups)) json('空白清单/' + label + '.json', F.blank(group))
json('空白清单/入组条件.json', globalThis.StudyConditions.blank())
put('初次讲者/统一操作包.zip', starterPack())
const pages = {
  报名与许可: [
    '登记码',
    '未参与开发',
    '未接触材料',
    '报名同意',
    '本地匿名记录',
    '录音使用授权',
    '外发另行批准，默认不外发',
    '撤销方式',
  ],
  双人标注各自独立填写: [
    '标注员',
    '场次',
    '片段',
    '定稿行',
    '明确转场或关系或反例',
    '主体',
    '谓词',
    '时间限定',
    '证据',
    '目标',
    '方向',
    '可接受动作集合',
    '无法判断原因',
  ],
  第三人逐项裁决: ['裁决员', '分歧代号', '证据范围', '采纳或排除', '理由'],
  静音再听声再全图: [
    '匿名码',
    '静音主体与变化',
    '听声后解释',
    '动作表达什么',
    '当前内容',
    '查找毫秒',
    '上一论点',
    '查找毫秒',
    '困难或退出',
  ],
  偏好与疲劳: [
    '匿名码',
    '前段清晰节奏质感疲劳',
    '后段清晰节奏质感疲劳',
    '前或后或平或缺',
    '理由',
    '长段前疲劳',
    '长段后疲劳',
    '不适',
    '中止时刻',
  ],
  后排读图: [
    '匿名码',
    '照度lx',
    '座位',
    '距离m',
    '屏宽高cm',
    '比例',
    '5秒指认位置',
    '耗时毫秒',
    '10秒的解释原话',
    '耗时毫秒',
    '关键词',
    '方向',
    '单位',
    '误把旧内容当现行',
  ],
  初次讲者: [
    '登记码',
    '已配账号',
    '配置秒数',
    '首页开始',
    '导入毫秒',
    '接收方和范围原话',
    '说明毫秒',
    '开讲毫秒',
    '有无引导',
    '锁屏',
    '撤图',
    '恢复',
  ],
  匿名交叉: [
    '匿名码',
    '静看5秒后的主题',
    '听原声30秒后的证据',
    '主线',
    '改口',
    '找回耗时毫秒',
    '选定帧毫秒',
    '显示异常',
  ],
  独立盲评: [
    '匿名试次',
    '主题0或1',
    '证据0或1',
    '主线0或1',
    '更正0或1',
    '错归因',
    '倒置',
    '误读旧数',
    '误读旧图',
    '判定依据',
  ],
}
for (const [title, fields] of Object.entries(pages))
  put('观察员备用空表/' + title + '.tsv', '\uFEFF' + fields.join('\t') + '\n')
const hashes = Object.entries(items).map(
  ([name, data]) => createHash('sha256').update(data).digest('hex') + '  ' + name,
)
writeFileSync(join(out, '分发文件.sha256'), hashes.join('\n') + '\n')
writeFileSync(join(out, target + '.zip'), zipSync(items))
console.log(JSON.stringify({ files: hashes.length, destination, archive: target + '.zip' }))
