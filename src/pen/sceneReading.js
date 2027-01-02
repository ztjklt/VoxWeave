// Context can narrow an existing public subject. It cannot choose the
// scene, add a word, fill a media slot, or infer a relation or quantity.
const pause = /[，,。.!！?？；;：:\n]/u
const compact = value => value.replace(/[\s\p{Cf}]/gu,'')
const reserved = /[0-9０-９%％￥¥“”「」《》]|引用|撤销|笔误|排除|延期|暂缓|作废|收回|删掉|放弃|取消|禁止|无需|有误|是假的|误导|比起|相较|更快|更慢|停滞|落后|延迟|下降|下滑/u
const uncertain = /没|未(?!来)|不(?!断|停|仅|少|同|错|但|光|知不觉)|无法|毫无|尚待|待定|模糊|忘了|忘记|如何|怎样|怎么/u
// In a form, accessory or measurement, the selected word may only
// modify the main noun. Leave that scene with its original artist.
const modifier = /^(?:的)?(?:清单|目录|记录|档案|证书|证明|申请|许可|授权|权限|安排表|封面|报告|截图|参数|设置|价格|费用|曲线|指数|图表|统计|速度|速率|周期|比例|[票证码单表卡器仪书])/u
const travel = /出行|旅途|返程|来回|沿途|途经|游览|徒步|远足|度假|自驾|登山|旅行|旅游|出游/u
const heading = /(?:前进|工作|发展|努力|研究|探索|职业|人生|团队|项目|创业|业务|学习|找到|辨别|指明|认清|把握|迷失|分清)(?:的)?方向|^(?:我们|大家|你们|他们|自己)?(?:的)?方向(?:已(?:经)?|变得|逐渐|渐渐|更|很|越来越)?(?:明确|明朗|清楚|清晰|确定|正确|一致)/u
const teaching = /板书|黑板|讲台|讲师|授课|教室|教师|老师|师生|课堂/u
const reading = /读书|阅读|看书|翻开|翻阅|温习|自习|看完|读完|课本|教材|书页|借阅/u
const recording = /(?:开始|正在|继续|重新|完成|结束)(?:了|着|一次|一段)?录音|录音(?:工作)?(?:已经?|正在|刚刚?)?(?:开始|进行|完成|结束)/u

export function unoccupiedScene(shot, text) {
  if (!shot || typeof shot.word !== 'string' || !shot.word || typeof text !== 'string') return
  if (shot.paperSober || shot.paperProof || shot.paperBlank || shot.paperQuiet ||
      shot.image || shot.artSlot || shot.artwork || shot.actorId || shot.listPart || shot.paired ||
      shot.ordinal || (shot.role && shot.role !== 'claim') || (shot.detail && shot.detail !== shot.phrase) ||
      shot.generated || shot.poster || shot.mark || shot.formula || shot.variable || shot.hasNotes ||
      shot.annotation || shot.items?.length || text !== shot.phrase) return
  return true
}

export function optionalReading(shot,text) {
  return unoccupiedScene(shot,text) && !reserved.test(text) && !uncertain.test(text)
}

export function sceneReading(shot, text) {
  if (!optionalReading(shot, text)) return
  const { picture, word } = shot
  const at = text.indexOf(word)
  if (at < 0 || at !== text.lastIndexOf(word)) return
  const left = compact(text.slice(0, at).split(pause).at(-1))
  const right = compact(text.slice(at + word.length).split(pause, 1)[0])
  if (modifier.test(right)) return
  const clause = left + word + right
  switch (picture) {
    case 'spark':
      if (/^(?:构思|新思路|顿悟|启发|启示)$/u.test(word) && !/启发式|启示录/u.test(clause)) return 'idea'
      if (word === '发明' && !/发明[人家者]|专利|产权/u.test(clause)) return 'creativity'
      return
    case 'clock':
      if (word === '方向' && heading.test(clause) && !/方向[盘键标灯角]|方向导数|向量|坐标/u.test(clause))
        return 'direction'
      if (word === '进度' && /稳步|逐步|一步步|一步一步|慢慢|一点点|循序渐进|按部就班/u.test(clause))
        return 'progress'
      if ((word === '计划' || word === '行程') && travel.test(clause) && !/活塞|气缸|计划生育/u.test(clause))
        return 'plan'
      return
    case 'garden':
      if (word === '成长' && /一起|共同|见证|陪伴|独立|茁壮|一路|个人|孩子|新人|团队/u.test(clause) &&
          !/成长[股值率型]/u.test(clause)) return 'growth'
      if (word === '生长' && /植物|盆栽|树苗|幼苗|草木|庄稼|作物|嫩芽|枝叶|根系|种子/u.test(clause) &&
          !/激素|因子|调节剂/u.test(clause)) return 'growth'
      return
    case 'book':
      if ((word === '课本' || word === '教材') && !/电子|数字|在线|屏幕|阅读器|扫描|课本费|教材费/u.test(clause))
        return 'book'
      if ((word === '学生' || word === '读者') && reading.test(clause) &&
          !/(?:学生|读者)[会群]|人数|读者来信/u.test(clause)) return 'study'
      if (word === '课程' && teaching.test(clause) && !/在线|网课|视频/u.test(clause)) return 'teacher'
      return
    case 'sound':
      if (word === '讲解' && teaching.test(clause) && !/讲解员|导览|参观/u.test(clause)) return 'teacher'
      if (word === '录音' && recording.test(clause) &&
          !/录音[棚室带键]|播放|回放|剪辑|转录|转写|手机|软件|电脑|系统|屏幕|回听/u.test(clause))
        return 'fieldRecorder'
      if (word === '歌声' && /舞台|演唱会|剧场|歌手|合唱|独唱/u.test(clause) &&
          !/播放|合成|模拟|生成|设备|音响|喇叭|音箱|扬声器|鸟/u.test(clause)) return 'microphone'
      return
    case 'mail':
      if (word === '寄出' && /信封|信件|家书|书信|邀请函|贺卡|明信片|信纸/u.test(clause) &&
          !/电子|邮箱|线上|快递|包裹/u.test(clause)) return 'mail'
      return
    case 'orbit':
      if (word === '连接起来' && /(?:线缆|插头|接头|电线|导线|电源线|连接线|线头|线束|插座)(?:直接|逐一|牢牢|重新|一起)?$/u.test(left) &&
          !/描述|示意|虚线|实线|箭头|关系|图[中上里]/u.test(clause)) return 'connection'
  }
}
