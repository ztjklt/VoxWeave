// A writer profile is a route, never a credential or an ASR provider.
export const group2 = 'test-group-2'
export const groupName = '测试模型组-2'
export const groupProviders = ['openai', 'gemini', 'deepseek']
export const groupServices = 'OpenAI、Gemini 和 DeepSeek'
export const groupSummary =
  'GPT-6 Luna 实时提炼，GPT-6.2 Sol 复核关键事实与分区，Gemini 3.8 Flash 核对关系，DeepSeek Flash 补漏，GPT-6.3 Astra 仲裁争议。'
export const hasGroup = (status) =>
  !!status?.modelGroups?.includes(group2) && groupProviders.every((id) => status[id] === true)
// A saved credential is not an instruction to involve another service.
// The guided local setup stays on the single writer until the speaker
// selects the group. Keep the route stable across prepare and refresh.
export function recommendedWriter(status) {
  if (!status.keyPreparation && hasGroup(status)) return group2
  return status.deepseek ? 'deepseek' : status.qwen ? 'qwen' : 'excerpt'
}

export const fieldWriter = (id) => id === 'deepseek' || id === group2

export function liveOptions(writer, enabled, structure = true, relations = true) {
  const active = !!enabled && fieldWriter(writer)
  return {
    startExploring: !!enabled,
    threadMode: active,
    reviewStructure: active && structure,
    reviewRelations: active && relations,
  }
}
