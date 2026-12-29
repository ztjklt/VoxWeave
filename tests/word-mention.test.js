import test from 'node:test'
import assert from 'node:assert/strict'
import { directWorkflow } from '../src/motion/workflow.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { pictureFor } from '../src/motion/album.js'

test('谈字词含义时不创设媒体、文档、软件或贴图', () => {
  for (const text of [
    '讨论“编程工具”的读音。', '「表格」一词的词源。', '这里列的是‘字幕’的解释。',
    '耳机这个词有两个字。', '讨论音轨的释义。', '用词典查「视频」的词义。',
  ]) {
    assert.deepEqual(directWorkflow([{id:'a',text}]),[])
    assert.equal(pictureFor(text), undefined)
    assert.equal(fieldIllustrations([{id:'a',label:text,kind:'note',w:560,panel:true,owner:'b'}]).size,0)
  }
})

test('同句可操作的文件、作品名和说明不丢', () => {
  for (const [text,kind] of [
    ['打开“温度记录”表格。','document'], ['我播放了《初春》这段视频。','media'],
    ['打开软件中的术语表。','software'], ['查看词义说明文档。','document'],
  ]) assert.equal(directWorkflow([{id:'a',text}])[0]?.kind, kind)
})
