import React from 'react'
import { inputAction } from './inputStartup.js'

const reasons = {
  deleted: '这张画布已在另一窗口删除',
  restricted: '原件内容或公开范围已变更',
  incomplete: '无法完整核对原件',
  unavailable: '暂时无法访问本机原件',
}

export function ArchiveNotice({ reason, retry, stage, leaveStage, studio, home }) {
  const recording = !!studio.state
  return (
    <div className="ca-paused" onPointerDown={e => e.stopPropagation()}>
      <section>
        <h2 role="alert">{stage ? '已暂停展示' : reasons[reason]}</h2>
        {!stage && <p>本窗口已停止投影、扫码浏览和公开导出。
          {reason === 'deleted' ? '可点「存档」另存为新画布。' :
            '如有未保存的修改，可点「存档」保留。请回到首页，从画布库核对原件。'}
        </p>}
        <div className="ca-actions">
          {recording && <button disabled={studio.state === '收尾中'} onClick={studio.toggle}>
            {inputAction(studio.state)}
          </button>}
          {stage ? <button onClick={leaveStage}>退出演示</button> : <>
            {reason === 'unavailable' && <button onClick={retry}>重新核对</button>}
            <button onClick={studio.showRecords}>查看本机原话</button>
            <button className="ca-save-button" aria-label="存档当前画布" onClick={studio.openArchive}>存档</button>
            <button onClick={home}>返回首页</button>
          </>}
        </div>
      </section>
    </div>
  )
}
