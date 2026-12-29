import assert from 'node:assert/strict'
import test from 'node:test'
import { microphoneLink } from '../src/recording.js'
import { accountScope } from '../src/accountScope.js'
import { accountLease } from '../server/accountLease.js'

function setup(service = 'aliyun') {
  const wires = [], notices = [], ends = []
  const link = microphoneLink({
    service, hints: '首选资料', start() {}, report: item => notices.push(item), finish: reason => ends.push(reason),
    connect() {
      const ws = {
        readyState: 0, sent: [],
        open() { this.readyState = 1; this.onopen() },
        close() { this.readyState = 3 },
        send(value) { this.sent.push(value) },
        receive(data) { this.onmessage({ data: JSON.stringify(data) }) },
      }
      wires.push(ws)
      return ws
    },
  })
  return { wires, notices, ends, link }
}

for (const service of ['aliyun', 'openai', 'gemini', 'whisper']) {
  test(service + ' 初次连接等待中撤销，不把已撤销的词发给刚打开的连接', () => {
    const { wires: [ws], link } = setup(service)
    try {
      link.updateContext({ hints: '手选项目' })
      ws.open()
      assert.equal(ws.sent[0], '手选项目')
    } finally { link.cancel() }
  })
}

for (const moment of ['前段结束后', '本段启动后', '停止但未送完']) {
  test('即时热词更新' + moment + '再次撤销，缓冲音频保持顺序，提示按最后一次授权', () => {
    for (let n = 1; n <= 30; n++) {
      const { wires, link, notices } = setup()
      try {
        const current = '手选项目' + n
        const count = (n * 61) % 190 + 1
        wires[0].open()
        wires[0].receive({ ready: true })
        link.frame(0)
        link.updateContext({ hints: '临时词表', recent: [{ text: '前一段的记录' }] })
        assert.ok(link.changeVocabulary())
        for (let i = 1; i <= count; i++) link.frame(i)
        if (moment === '停止但未送完') {
          link.stop()
          link.updateContext({ hints: current })
        }
        wires[0].receive({ end: true })
        const next = wires[1]
        if (moment === '前段结束后') link.updateContext({ hints: current })
        next.open()
        if (moment === '本段启动后') link.updateContext({ hints: current })
        next.receive({ ready: true })
        if (moment === '本段启动后') {
          assert.equal(next.sent[0], '临时词表')
          const firstAudio = next.sent.findIndex(Number.isInteger)
          const update = next.sent.findIndex(x => String(x).startsWith('context:') && x.includes(current))
          assert.ok(update >= 0 && update < firstAudio, '首帧前必须刷新已经撤销的文字提示')
          assert.match(notices.find(r => r.changedVocabulary).warning, /再次|仍需|未生效/)
        } else assert.equal(next.sent[0], current)
        assert.equal(wires.length, 2)
        assert.ok(!JSON.stringify(next.sent).includes('前一段的记录'))
        assert.deepEqual(wires.flatMap(ws => ws.sent.filter(Number.isInteger)),
          Array.from({ length: count + 1 }, (_, i) => i))
      } finally { link.cancel() }
    }
  })
}

test('换账号后即使停在下一帧之前也不得发送旁路上下文或触发切换', async () => {
  const lease = accountLease()
  accountScope.observe(lease.version())
  const { wires: [ws], ends, link } = setup()
  try {
    ws.open()
    ws.receive({ ready: true })
    const sent = ws.sent.length
    await lease.change({ change() {} }, { action: 'save', provider: 'aliyun' }, () => {})
    accountScope.observe(lease.version())
    link.updateContext({ hints: '账户切换后的新资料' })
    assert.equal(ws.sent.length, sent)
    assert.equal(link.changeVocabulary(), false)
    assert.equal(ends.length, 1)
    assert.match(ends[0], /服务账号已变更/)
  } finally { link.cancel() }
})
