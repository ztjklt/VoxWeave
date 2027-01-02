import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { chapterTabs } from '../src/fieldChapter.js'

function grouped(lines) {
  const groups = lines.map((group, i) => ({
    id: 'section' + i, label: '片段 ' + (5 + i),
    items: group.map((text, j) => ({ id: 'note' + i + '-' + j, text, role: 'claim' })),
  }))
  return layoutField({ theme: 'ink', engineVersion: 2, narrated: true, sceneMode: 'talk',
    activeId: 'note2-0', links: [], branches: [
      { id: 'subject', label: '天文观测站', role: 'navigation', collection: true, groups },
    ] }, { simpleMotion: true })
}


function sample() {
  return grouped([
    ['天文观测站今天开放。'],
    ['停车场周六免费。'],
    ['天文观测站需要维修。', '望远镜已经收好。'],
  ])
}

test('归到同一话题后，只有本节也明确说出的主题能与原编号一起上纸', () => {
  const world = sample()
  const before = structuredClone(world)
  const tabs = chapterTabs(world)
  assert.equal(tabs.get('section0')?.head, '天文观测站')
  assert.equal(tabs.get('section0')?.number, '05')
  assert.equal(tabs.get('section1'), undefined)
  assert.equal(tabs.get('section2')?.number, '07')
  assert.equal(tabs.get('section2')?.head, '天文观测站')
  assert.deepEqual(structuredClone(world),before)
})

test('撤销、越界、歧义和人工安排不能提供节标题', () => {
  for (const [id, patch] of [
    ['section2',{ visible:false }], ['section2',{ edited:true }], ['subject',{ hidden:true }],
    ['subject',{ label:'隔壁的观测站' }], ['subject',{ image:{} }], ['subject',{ collection:false }],
    ['note2-1',{ withdrawn:true }], ['note2-1',{ redacted:true }], ['note2-1',{ private:true }],
    ['note2-1',{ manual:true }], ['note2-1',{ ordinal:4 }], ['note2-1',{ role:'correction' }],
    ['note2-0',{ final:false }], ['note2-0',{ role:'reported' }], ['note2-0',{ artSlot:{} }],
    ['note2-0',{ text:'天文观测站已经开放。' }], ['note2-0',{ repair:{} }], ['note2-0',{ inside:'section1' }],
  ]) {
    const world = sample()
    Object.assign(world.byId.get(id),patch)
    assert.equal(chapterTabs(world).has('section2'),false,id + JSON.stringify(patch))
  }
  const world = sample()
  world.nodes.push({...world.byId.get('note2-0')})
  assert.equal(chapterTabs(world).has('section2'),false)
  assert.equal(chapterTabs({...sample(),bridge:{}}).size,0)
})
