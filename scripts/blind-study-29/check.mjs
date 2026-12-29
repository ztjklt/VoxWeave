// Local read-only validator. The UI uses exactly the same predicates.
import fs from 'node:fs'
import '../blind-study/core.js'
import './rules.js'
import './condition.js'
import './report.js'

const { BlindStudy: B, FieldStudy: F, StudyReport: R, StudyConditions: C } = globalThis
const args = process.argv.slice(2)
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
try {
  if (!args.length)
    throw Error('请在第一个参数提供空白方案已填副本、登记清单或实际主持文件，后面跟本组记录。')
  const [host, ...files] = args.map(read)
  let result
  if (host.type === 'conditions') result = C.verify(host, files)
  else if (host.type === 'setup') {
    F.validate(host)
    result = {
      group: host.group,
      planned: host.roster.length,
      status: '格式就绪，材料原件需由本地页面核对。',
    }
  } else if (host.type === 'director') {
    B.validatePlan(host)
    result = files.length ? R.crossReport(host, files) : { planned: 12, viewings: 24, status: '尚无答卷' }
  } else {
    F.verifyHost(host)
    F.check(
      files.every((f) => ['answer', 'grades'].includes(f.type)) &&
        files.filter((f) => f.type === 'grades').length <= 1,
      '本组包含未知或重复盲评分。',
    )
    result = files.length
      ? R.report(
          host,
          files.filter((f) => f.type === 'answer'),
          files.find((f) => f.type === 'grades'),
        )
      : { planned: host.schedule.length, status: '尚无答卷' }
  }
  console.log(JSON.stringify(result, null, 2))
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
