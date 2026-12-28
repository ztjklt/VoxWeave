import assert from 'node:assert/strict'
import test from 'node:test'
import { bookLeaf, projectBook } from '../src/bookMesh.js'

test('翻页沿书脊旋转，保持纸张弧长，顶点始终在画幅内', () => {
  for (let i = 0; i <= 40; i++) {
    const leaf = bookLeaf(i / 40)
    for (const v of [0, 1]) {
      let prev = leaf(0, v),
        length = 0
      assert.equal(Math.abs(prev.x) + Math.abs(prev.z), 0)
      for (let j = 1; j <= 80; j++) {
        const vertex = leaf(j / 80, v)
        length += Math.hypot(vertex.x - prev.x, vertex.z - prev.z)
        const [x, y] = projectBook(vertex.x, vertex.y, vertex.z)
        assert.ok(x > 0 && x < 260 && y > 0 && y < 200)
        prev = vertex
      }
      assert.ok(Math.abs(length - 99) < 0.001)
    }
  }
  assert.ok(bookLeaf(0)(1, 0).x > 90)
  assert.ok(bookLeaf(0.5)(1, 0).z > 95)
  assert.ok(bookLeaf(1)(1, 0).x < -90)
})
