// Retain the existing official workflow and grading engine, stripping the
// standalone rehearsal and its answers from the material sent to a session.
export function formalEntry(source) {
  const replace = (from, to) => {
    if (!source.includes(from)) throw Error('正式交叉入口发生变化，请检查 ' + from.slice(0, 34))
    source = source.replace(from, to)
  }
  function span(from, to, replacement) {
    const first = source.indexOf(from),
      last = source.indexOf(to, first + from.length)
    if (first < 0 || last < 0) throw Error('上游入口变化，请核对 ' + from)
    source = source.slice(0, first) + replacement + source.slice(last)
  }
  span(
    'const demos = [',
    '// Hash every chunk.',
    `
function home(){
  show(
    nav('四场观众理解试验','正式交叉　 /　现场观察',null),
    el('div','grid',
      card(title('准备试验'),
        txt('四场未参与调参的原声，每场各两版等长录像。先冻结范围和问题。'),
        row(jsonPicker('导入真实清单',openPacket),link('空白清单','manifest.json'))),
      card(title('独立任务'),
        txt('请主持人预先装入本机材料。标注、裁决、观看和盲评分别使用独立文件。'),
        row(jsonPicker('打开任务文件',openPacket))),
      card(title('主持人留存'),txt('重新打开同一份主持文件，再导入标注、裁决、答卷和评分。'),
        row(jsonPicker('打开主持文件',openPacket),link('观察模板','observations.json'))),
      card(title('判读旧数与截图'),txt('保存正式结果后，回到现场观察完成额外盲评。无真人答卷时观众收益未测。'),
        Object.assign(el('a','','返回现场观察'),{href:'../blind-study-29/index.html'}))))
}
`,
  )
  replace(
    'async function openPacket(task) {',
    "async function openPacket(task) {\n  assert(task.simulation === false, '这里只能装入正式试验文件。')",
  )
  replace(
    "assert(task.simulation, '观众答卷需要通过主持文件导入。')\n      return demoReview(task)",
    "throw Error('观众答卷需要通过主持文件导入。')",
  )
  replace('const demo = task.simulation', 'const demo = false')
  replace("const intro = demo ? '合成演练' : '观众试次'", "const intro = '独立观看'")
  replace('我没有看过这两段材料。', '我未参与开发或看过材料，已同意匿名记录。感到不适可按 Esc 立即停看。')
  replace(
    "const screen = el('div', demo ? 'media' : 'media viewing', video || board(t, 0))",
    "const screen = el('div', 'media viewing', video)",
  )
  span(
    '    const setPicture = () => {',
    '    const invalidate = () => {',
    '    const setPicture = () => {}\n',
  )
  replace(
    "    document.addEventListener('visibilitychange', invalidate)",
    `    document.addEventListener('visibilitychange', invalidate)
    let halted=false
    const halt=(e)=>{
      if(e.key!=='Escape'||halted)return
      halted=true
      answer.valid=false
      audio.pause()
      video.pause()
      document.removeEventListener('visibilitychange',invalidate)
      document.removeEventListener('keydown',halt)
      document.body.className=''
      show(card(title('已立即停止观看'),txt('本次记为不适中止。保存这条记录，不要再次接触题目。'),
        button('保存不适中止记录',()=>download(B.packet(task,'interruption',{viewer:task.viewer,trial:t.id,discomfort:true,completed:results.length}),'不适中止'))))
    }
    document.addEventListener('keydown',halt)`,
  )
  replace(
    '          results.push(answer)',
    "          document.removeEventListener('keydown',halt)\n          results.push(answer)",
  )
  replace('      const tick = () => {', '      const tick = () => {\n        if(halted)return')
  replace('      const watch = (now) => {', '      const watch = (now) => {\n        if(halted)return')
  replace(
    '          answer.wallMs = Math.round(performance.now() - started)',
    '          answer.wallMs = Math.round(performance.now() - started)\n          answer.valid &&= Math.abs(answer.wallMs - 30000) <= 900',
  )
  replace(
    '            if (demo) demoReview(done)\n            else\n              show(',
    '            show(',
  )
  replace(
    "        demo ? txt('这是两段合成语音和示意画布。不会进入真人盲测。', 'warn') : unexposed.label,",
    '        unexposed.label,',
  )
  replace("card(title('试次 ' + t.id), ...rows)", "card(title('独立判分'), ...rows)")
  const last = source.indexOf('function demoReview(')
  if (last < 0) throw Error('未能隔离旧演练。')
  return source.slice(0, last) + 'home()\n'
}
