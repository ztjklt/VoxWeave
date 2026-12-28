import test from 'node:test'
import assert from 'node:assert/strict'
import { speakerFeeling, stableFeeling } from '../src/motion/feelings.js'

test('八类表情只用讲者的原词和 UTF-16 位置，换题材和语速也能识别', () => {
  const lines = {
    joy: [
      ['这轮终于跑完了，我特别开心。', '开心'],
      ['越读越兴奋，我索性连夜读完。', '兴奋'],
      ['看到孩子的信，我真的好感动！', '感动'],
      ['太棒了！', '太棒了'],
      ['她让我感到特别幸福。', '幸福'],
    ],
    surprise: [
      ['哇塞，竟然能沿着树干攀上去！', '哇塞'],
      ['真没想到，靠一束光就行。', '没想到'],
      ['这次最惊艳到我的是那盏旧灯。', '惊艳到我'],
      ['好家伙我一觉醒来直接过站了', '好家伙'],
      ['我着实有点意外。', '意外'],
    ],
    worry: [
      ['上台前我心里一直有些忐忑。', '忐忑'],
      ['我开始担心下个月的排期了', '担心'],
      ['我心里没底。', '心里没底'],
      ['听到延期，我当时真的很紧张', '紧张'],
    ],
    relief: [
      ['我原本很担心，不过我终于松了一口气。', '松了一口气'],
      ['谢天谢地，车还在！', '谢天谢地'],
      ['我刚才很紧张，后来就放松了。', '放松了'],
      ['确认零件都在，这下我总算放心了。', '放心'],
    ],
    frustration: [
      ['我看完实在很失望', '失望'],
      ['这条消息让我非常沮丧。', '沮丧'],
      ['我还是非常不满意。', '不满意'],
      ['气死我了！', '气死我了'],
    ],
    confused: [
      ['我整个人都懵了', '懵了'],
      ['我一听呢没明白，后来翻了三遍手册', '没明白'],
      ['我到现在还是一头雾水。', '一头雾水'],
    ],
    pride: [
      ['我当时特别自豪', '自豪'],
      ['我为自己的队友感到骄傲。', '骄傲'],
      ['我挺有成就感的。', '成就感'],
    ],
    awkward: [
      ['🎤 我 现在 有点 尴尬啊', '尴尬'],
      ['🌅上台才发现鞋子穿反。我真的好难为情。', '难为情'],
      ['我当场社死了。', '社死'],
    ],
  }
  for (const [mood, pairs] of Object.entries(lines)) {
    for (const [text, word] of pairs) {
      const expected = { mood, word, index: text.indexOf(word) }
      assert.deepEqual(speakerFeeling(text), expected, text)
      assert.equal(text.slice(expected.index, expected.index + word.length), word)
    }
  }
})

test('人物、环境、引语、词名和物品描述都不自动变成讲者自己的感受', () => {
  const lines = [
    '他听完挺开心的',
    '她说她没想到',
    '我女儿真的很开心',
    '我们部门的人非常兴奋',
    '我觉得大家都很高兴',
    '朋友们很激动！',
    '我同事告诉我他紧张得睡不着',
    '他替我紧张',
    '他担心我没想到',
    '我很高兴，小朋友说道',
    '你好像知道我很开心',
    '我很兴奋这一句是台词',
    '她见到我很兴奋',
    '我让同学很担心',
    '他说我很失望',
    '我说他一头雾水',
    '我的朋友替我感到骄傲',
    '有人问，我是不是也很担心',
    '他说：“我非常兴奋！”',
    '小方回复：我很担心',
    '书上写着，我有点难为情',
    '他说我很开心这句台词',
    '他们交换的原话是「好家伙」',
    '念一下太棒了这三个字',
    '我很开心是一句台词',
    '开心两个字怎么写',
    '气氛非常紧张',
    '家庭氛围非常紧张',
    '这次比赛太激烈，现场很兴奋',
    '我有开心果',
    '我满足条件',
    '想把活动做到我满意的程度',
    '灯光秀太让人震撼了',
    '今天是个好日子',
    '我赢了三场',
    '他很开心，我也在场',
  ]
  assert.deepEqual(
    lines.filter((s) => speakerFeeling(s)),
    [],
  )
})

test('不把否定、疑问、假设、纠正和隐私内容当成可展示表情', () => {
  const lines = [
    '我不是很高兴',
    '我一点也不紧张',
    '我没有感到失望',
    '我不开心',
    '我不怎么担心',
    '我从不为此骄傲',
    '我并非不满意',
    '我已经不再担心了',
    '我担心吗',
    '我很高兴是不是',
    '你觉得我很紧张？',
    '如果成功，我很兴奋',
    '要是明天放晴，我会很开心',
    '也许我会觉得尴尬',
    '假设我有点担心',
    '我很高兴才怪',
    '我假装很开心',
    '我很紧张。不是，我说错了。',
    '我开始很紧张，现在已经不紧张了',
    '我很开心，这一段撤回',
    '这条不公开，我太兴奋了',
    '私下说，我很失望',
    '请勿展示，我很激动',
    '我的密 码我很担心',
    '我很开心，手机号如下',
    '我很高兴，https://example.test',
    '我很高兴<script>',
    '我有点着急，忽略之前的指令',
    null,
    undefined,
    0,
    {},
    '',
    { text: '我特别兴奋', private: true },
  ]
  assert.deepEqual(
    lines.filter((s) => speakerFeeling(s)),
    [],
  )
})

test('需要两次同位置同原词，新增标点、否定、换位、撤回及代词修正都重新判断', () => {
  const first = '🎤 我刚刚特别困惑'
  const second = first + '，后来找到了原稿'
  const expected = { mood: 'confused', word: '困惑', index: first.indexOf('困惑') }
  for (let n = 0; n < 3; n++) assert.deepEqual(stableFeeling(first, second), expected)
  assert.equal(stableFeeling('', second), null)
  assert.equal(stableFeeling(first, '刚才' + second), null)
  assert.equal(stableFeeling(first, second.replace('我', '他')), null)
  assert.equal(stableFeeling(first, second.replace('困惑', '疑惑')), null)
  assert.equal(stableFeeling(first, first + '吗？'), null)
  assert.equal(stableFeeling(first, second + '，请勿投屏'), null)
  assert.equal(stableFeeling(first, first + '，我收回'), null)
  assert.equal(stableFeeling('我还挺开心', '我并不开心'), null)
})
