// Concrete, observed interactions only. Pair and trio use the same actor
// parser as other games. A teaching scene needs the learner in the clause.
const learner = '(孩子|小孩|小朋友|女儿|儿子|妹妹|弟弟|学生|学员|同学|徒弟|新手|我|他|她)'
const lesson = '(?:手把手地?)?教(?:着|了)?' + learner + '(?:学|怎么|如何)?'
const jacket = '(?:(?:外套|衣服|上衣|夹克)(?:上)?的?)?拉链'
export const cooperationForms = [
  ['dustpanDuo','pair', /(?:打扫|清扫|扫)(?:了|着|过|完了?)?(?:地面?|落叶|院子)/u, /把(?:地面?|落叶|院子)扫(?:干净了?|完了?)/u],
  ['tentPitch','pair', /(?:动手)?(?:搭建|搭|支|架设)(?:着|了|好|起|好了|起了|起了?来)?(?:[一那这]?[顶个])?帐篷/u,
    /把(?:[一那这]?[顶个])?帐篷(?:搭建|搭|支|架)(?:好了?|了?起来|起来了)/u],
  ['longRopeLeap','trio', /跳(?:了|起了?|着)?(?:长|大)绳/u],
  ['dumplingPartners','pair', /(?:动手)?包(?:了|着|起了?|好|好了|完了?)?(?:一盘|一锅|一些|几个|一顿)?(?:饺子|水饺)/u],
  ['kickboardLesson','single', lesson+'(?:游泳打腿|游泳|用浮板打腿)'],
  ['chopstickLesson','single', lesson+'(?:拿|握|使用|用)筷子(?:夹(?:菜|豆子))?'],
  ['pianoFingering','single', lesson+'弹钢琴'],
  ['zipperHelp','single', '(?:帮|替|给)'+learner+'(?:把'+jacket+'拉(?:上|好了?|起来)|拉(?:了|好|上|好了|上了)?'+jacket+')'],
  ['skateLesson','single',lesson+'(?:滑轮滑|滑旱冰|轮滑|滑直排轮)'],
]
export const cooperationCue = /扫|帐篷|绳|饺|泳|打腿|筷|钢琴|拉链|轮滑|旱冰|直排轮/u
