import React, { useState } from 'react'
import { archiveMessage, downloadFile, loadSession } from './sessions.js'
import { canvasBackup, importCanvasBackup, readCanvasBackup, saveEditingCopy } from './backupFile.js'
import { speakerReview } from './archiveSafety.js'

export function CanvasBackup({ canvas, busy, error, back, run }) {
  const [file, setFile] = useState(null)
  const [secret, setSecret] = useState('')
  const [again, setAgain] = useState('')
  const [withCopy, prepare] = useState(false)
  const [editingTitle, setEditingTitle] = useState(() =>
    '旧版·' + Array.from(canvas?.title || '').slice(0, 8).join(''))
  const exporting = !!canvas
  const matches = !exporting || secret === again
  const ready = matches && !!secret.trim() && (exporting ? Array.from(secret.trim()).length >= 8 : !!file)
  function submit(e) {
    e.preventDefault()
    if (!ready || busy) return
    run(async () => {
      if (!exporting) return importCanvasBackup(file, secret)
      const entry = await loadSession(canvas.id, canvas)
      const blob = await canvasBackup(entry, secret)
      let editingCopy
      if (withCopy) {
        try {
          editingCopy = await saveEditingCopy(blob, secret, editingTitle)
        } catch (issue) {
          throw Object.assign(Error('未能创建副本，下载尚未开始。' + archiveMessage(issue)
            + '也可以取消勾选，只下载备份。'), { name: 'ArchiveError' })
        }
      }
      const name = '织语备份-' + new Date().toISOString().slice(0, 10) + '.zhiyu'
      try {
        downloadFile(name, blob)
      } catch (issue) {
        // Retry only the encrypted snapshot, even if the original has changed.
        if (editingCopy) return { editingCopy, retry: downloadFile.bind(null, name, blob) }
        throw issue
      }
      if (editingCopy) return { editingCopy }
    })
  }
  return (
    <form className="ca-confirm ca-backup" onSubmit={submit}>
      <h3>{exporting ? '保存加密备份' : '从加密备份恢复'}</h3>
      {exporting && <strong>{canvas.title}</strong>}
      <p>{exporting
        ? '只备份当前画布，包含原文、私有资料、讲者备注与已保存的图片。其他命名版本、录音和模型配置密钥不包含在内。'
        : '仅选择你信任的织语备份。在本机恢复为副本，保留手选资料。不会自动打开、收音或联网提炼。'}</p>
      {exporting && <p>旧版直接保存原画布，可能永久丢失取景、分组和使用记录。请先创建旧版编辑副本。</p>}
      <details className="ca-older" onToggle={e => {
        if (!e.currentTarget.open) prepare(false)
      }}>
        <summary>需要用旧版编辑？</summary>
        <p>先确认加密备份已保存。在旧版只打开单独命名的副本，找不到时不要改原画布。
          在新版可从副本的「旧版编辑前」恢复编辑前的状态。两边的修改不会自动合并。</p>
        {exporting && (
          <label>
            <input type="checkbox" checked={withCopy} disabled={busy}
              onChange={e => prepare(e.target.checked)} />
            <span>验证备份，在本机画布库创建编辑副本
              <small>副本和「旧版编辑前」存档各占一份本机空间，均含私有资料及讲者备注。
                两版分库时，只有确认旧版能将备份导入为独立副本，才可继续。导入后请核对名称。</small>
            </span>
          </label>
        )}
      </details>
      {exporting && withCopy && <label>旧版副本名称
        <input value={editingTitle} required disabled={busy}
          onChange={e => setEditingTitle(e.target.value)} />
        <small>另取 1 至 11 个字，便于在旧版辨认。原画布、备份和「旧版编辑前」保留原题。</small>
      </label>}
      {!exporting && <label>织语备份文件
        <input type="file" accept=".zhiyu" disabled={busy} autoFocus
          onChange={e => setFile(e.target.files?.[0] || null)} />
      </label>}
      <label>备份口令
        <input type="password" autoFocus={exporting} value={secret} disabled={busy}
          autoComplete="off" maxLength={1024} onChange={e => setSecret(e.target.value)}
          placeholder={exporting ? '至少 8 个字符，建议使用长口令' : '输入备份时设置的口令'} />
      </label>
      {exporting && <>
        <label>再次输入口令
          <input type="password" autoComplete="off" maxLength={1024} disabled={busy} value={again}
            onChange={e => setAgain(e.target.value)} />
        </label>
        <p>{again && !matches ? '两次口令不一致。' : '请单独保管口令。织语不保存口令，忘记后无法找回。'}</p>
      </>}
      {error && <p className="ca-error" role="alert">{error}</p>}
      <div className="ca-actions">
        {!exporting && <button type="button" disabled={busy || !ready}
          onClick={() => run(async () => ({ review: speakerReview(await readCanvasBackup(file, secret)) }))}>
          本机核对
        </button>}
        <button type="button" disabled={busy} onClick={back}>取消</button>
        <button type="submit" disabled={busy || !ready} className="ca-primary">
          {busy ? '处理中…' : exporting ? (withCopy ? '创建副本并下载' : '下载备份') : '恢复到画布库'}
        </button>
      </div>
    </form>
  )
}
