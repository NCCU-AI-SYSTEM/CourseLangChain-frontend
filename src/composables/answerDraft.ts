/**
 * 選課助理的答案草稿(後端 STREAM_ANSWER=on 時的 answer_delta / answer_retract 事件)。
 *
 * - answer_delta:答案生成中、已過後端送出閘門的完整行,接在草稿後面。畫面以淡色加「核對中」顯示。
 * - answer_retract:那次生成最後變成查資料(工具呼叫),或這一題失敗;草稿清掉。
 * - 最後那則一般文字(data)是經過完整核對的最終答案,整段取代草稿。
 *
 * 沒有草稿時,文字照舊一段段接在 output 後面(政大 AI 助手逐 token 串流就是這樣)。
 * 純函式、回傳新物件,useChat 拿回傳值寫回 ref。
 */
export interface AnswerText {
  output: string;
  draft: string;
}

export function applyDelta(state: AnswerText, text: unknown): AnswerText {
  if (typeof text !== "string" || !text) return state;
  return { ...state, draft: state.draft + text };
}

export function applyRetract(state: AnswerText): AnswerText {
  return state.draft ? { ...state, draft: "" } : state;
}

/** 一般文字事件。有草稿時它就是最終答案,取代草稿;沒有草稿時照舊接在後面。 */
export function applyText(state: AnswerText, token: string): AnswerText {
  if (state.draft) return { output: token, draft: "" };
  return { ...state, output: state.output + token };
}

/**
 * 草稿的 markdown 設定:不渲染圖片與連結。草稿還沒經過完整核對,
 * 後端閘門也會在出現連結時停送,這裡是同一道防線的前端這一側。
 */
export const DRAFT_DISABLED_RULES = ["image", "link", "autolink", "linkify"];
