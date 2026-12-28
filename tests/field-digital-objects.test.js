import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIllustrations } from '../src/fieldIllustrations.js'

const icon = (label, extra = {}) =>
  fieldIllustrations([{ id: 'a', kind: 'note', panel: true, w: 568, label, ...extra }]).get('a')?.kind

test('明确的查找、推理和软件开发分别使用三种物件', () => {
  for (const text of ['搜索资料', '在库里查询文档', '搜不到旧文件', '找不到之前的记录', '检索海报']) {
    assert.equal(icon(text), 'search', text)
  }
  for (const text of [
    '用 AI 整理资料',
    '智能体自动执行归档',
    '部署大模型',
    '让人工智能分析图片',
    '模型正在推理',
  ]) {
    assert.equal(icon(text), 'chip', text)
  }
  for (const text of ['开发一款 APP', '写软件', '用智能体写代码', '开发应用', '制作小程序']) {
    assert.equal(icon(text), 'program', text)
  }
})

test('不为假设、否定、抽象同名、旁白和非软件用途套用动画', () => {
  for (const text of [
    '搜索引擎',
    '找不到方向',
    '查询语言',
    '假设查询资料',
    '不搜索文献',
    '不再开发应用',
    '开发应用场景',
    '人工智能的未来',
    '原理模型',
    '模型飞机',
    '调用模型飞机',
    'AI 是什么？',
    '假如用 AI',
    '没有调用模型',
    '不写代码',
    'APP排名',
    '写苹果Apple',
    '可能让智能体分析图片',
    '智能体能够做什么？',
  ]) {
    assert.ok(!['program', 'chip', 'search'].includes(icon(text)), text)
  }
  assert.equal(icon('查询文件', { detail: '还没确定是否查询文件' }), undefined)
  assert.equal(icon('写代码', { image: 'local' }), undefined)
  assert.equal(icon('运行模型', { formula: {} }), undefined)
  assert.equal(icon('模型推理', { mark: {} }), undefined)
  assert.equal(icon('处理资料', { detail: '用智能体查询文档' }), undefined)
  assert.equal(icon('读取文件夹的数据'), 'workspace')
})
