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
// Keep the same single writer in browsers and on desktop. Explicit choices
// are applied by routeDefaults and routesFor, independently of key preparation.
export function recommendedWriter(status) {
  return status.deepseek ? 'deepseek' : status.qwen ? 'qwen' : 'excerpt'
}

export const fieldWriter = (id) => id === 'deepseek' || id === group2

// A DeepSeek Flash choice does not authorize the separate V4 Pro reviews.
// The named multi-model group has its own explicitly described reviewers.
export function reviewOptions(writer, choice) {
  const group = writer === group2
  const selected = choice?.writer === writer && fieldWriter(writer)
  const structure = selected ? choice.structure === true : group
  const relations = selected ? choice.relations === true : group
  return { structure, relations, changed: structure !== group || relations !== group }
}

export function liveOptions(writer, enabled, structure = writer === group2, relations = writer === group2) {
  const active = !!enabled && fieldWriter(writer)
  return {
    startExploring: !!enabled,
    threadMode: active,
    reviewStructure: active && structure === true,
    reviewRelations: active && relations === true,
  }
}
