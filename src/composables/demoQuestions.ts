/** 示範題的純函式(不碰 Vue 與網路,方便測試);用法見 useDemoQuestions.ts */

/** 後端回的 questions:只留非空字串 */
export function parseDemo(data: any): string[] {
  if (!data?.enabled || !Array.isArray(data.questions)) return [];
  return data.questions.filter((q: unknown): q is string => typeof q === "string" && q.trim().length > 0);
}

/** 範例以外的示範題,依後端順序 */
export function extraQuestions(all: string[], examples: string[]): string[] {
  const shown = new Set(examples);
  return all.filter((q) => !shown.has(q));
}
