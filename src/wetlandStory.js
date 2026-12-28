// A fictional rehearsal, independent of any recording. The last sentence
// refers to an earlier heading without adding an unsupported new point.
const topic = '月牙湾湿地'
export const wetlandChapters = [
  ['潮涨', '这是一个虚构的故事。月牙湾湿地，原来长着一片茂密的红树林。', '月牙湾湿地原有茂密的红树林'],
  [
    '填河',
    '涨潮的时候，海水一直流到树根底下。后来岸边修路，湿地里的几条河道被填平了。',
    '湿地里的几条河道被填平了',
  ],
  ['砍树', '有一天退潮，泥地上露出了一排树桩。我这才发现，沿岸的红树也被砍了。', '沿岸的红树也被砍了'],
  [
    '幸存',
    '我听见水边有动静，是只小螃蟹。顺着它爬的方向看去，拐弯处的几棵红树还活着。',
    '拐弯处的几棵红树还活着',
  ],
  ['承诺', '我问施工队，这片泥地往后怎么办？他们答应，等工程结束，就在湿地补种红树。', '施工队答应补种红树'],
  [
    '栽苗',
    '那一年，岸上还是光秃秃的。第二年春天，志愿者踩进泥里，亲手补种了一排小红树。',
    '志愿者补种了一排小红树',
  ],
  ['数年后', '又过了几年，原先堵住的河道通了，白鹭飞回来筑巢。月牙湾湿地已经恢复了。', '月牙湾湿地已经恢复'],
  ['回访', '我们再回到月牙湾湿地。'],
]

export function wetlandStory(step = 0) {
  const spoken = wetlandChapters.slice(0, step)
  const points = spoken.flatMap(([, , point]) => (point ? [point] : []))
  return {
    title: '湿地的变化',
    subtitle: '月牙湾 · 虚构故事',
    theme: 'ink',
    speech: 'local',
    writer: 'excerpt',
    saving: false,
    showcase: true,
    voiceDemo: 'wetland',
    topicStep: step,
    overview: true,
    records: spoken.map(([, text]) => ({ text })),
    outline: points.length ? [{ label: topic, points, pointSources: points.map((_, i) => i) }] : [],
    sources: points.length ? { [topic]: spoken.map((_, i) => i) } : {},
  }
}
