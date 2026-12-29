// Only the Home form may opt into a different recognizer. Never rewrite a
// saved session, clear its pending reviews, or update the global defaults.
export function localSpeakerChoice(status, mode, speech, writer, changes, otherProcessing, grantReview) {
  if (!status?.whisper || !status.speakers || status.waiting || changes.length) return null
  if (mode !== 'voice' && mode !== 'file') return null
  if (speech !== 'whisper-speakers' && speech !== 'whisper') return null
  const separate = speech === 'whisper-speakers'
  return {
    note: (separate ? '本场按声音分人，待核对的原话暂不投屏' : '本场不分发言人') +
      (grantReview ? '。切换后需重新确认一键授权和云端补图' : ''),
    action: !separate ? '改为按声音分人' :
      writer === 'excerpt' && !otherProcessing && !grantReview ? '只记原话，不分发言人' : '本场不分发言人',
    patch: { [mode === 'file' ? 'fileSpeech' : 'speech']: separate ? 'whisper' : 'whisper-speakers' },
  }
}
