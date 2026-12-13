import { computed, onUnmounted, ref } from "vue";
import { validRequestId } from "../utils/requestId";
import {
  CONNECT_TEXT,
  createTimer,
  displayText,
  parseProgress,
  parseQueue,
  parseSearch,
  pickPhase,
  QUEUE_STARTED_TEXT,
  queueDeadline,
  queueLeftSec,
  queueText,
  waitingFor,
  type ProgressStage,
  type ThoughtLine,
} from "./answerProgress";
import { applyDelta, applyRetract, applyText } from "./answerDraft";

export interface UseChatOptions {
  input: string;
  sessionId: string;
  /** SSE 端點,預設打排課系統的 /api/ask。政大 AI 助手走不同 host,由呼叫端傳入絕對網址。 */
  endpoint?: string;
  /** 政大 AI 助手的「查現場」開關:有給才會在網址加 live=on|off(排課系統不傳,後端行為不變) */
  live?: boolean;
  onFinish?: (message: ChatMessage) => void;
  onError?: () => void;
}

/** 動作區塊標題前的動詞:後端 step 事件的 verb → 畫面上的字 */
export const VERB_LABEL: Record<string, string> = {
  search: "搜尋資料庫",
  grep: "比對關鍵字",
  page: "讀取頁面",
  form: "讀取表單",
  contacts: "查詢聯絡人",
  links: "抽取連結",
};

/**
 * 開一條 SSE 對話串流:發問、吃 token、處理 status/courses 側通道與 error 欄位、
 * 維護等待狀態列的耗時計時器。
 *
 * Chat.vue(選課助理)與 AssistantChat.vue(政大 AI 助手)共用同一套邏輯——
 * 差別只在 endpoint,以及選課助理另外要理會 candidates / plans(課程候選與排課方案卡片的側通道)。
 */
export function useChat(options: UseChatOptions) {
  const endpoint = options.endpoint ?? "/api/ask";

  const output = ref("");
  // 答案草稿(選課助理 STREAM_ANSWER=on):生成中、還沒經過完整核對的文字,最終答案到了就被取代(answerDraft.ts)
  const draft = ref("");
  const canStop = ref(false);
  const outputError = ref(false);
  // 後端側通道送來的候選課程,渲染成「加入課表」卡片(course_id 未經 LLM 轉述)
  const candidates = ref<CourseCandidate[]>([]);
  // 同一條側通道送來的排課方案,渲染成「套用此方案」卡片(只有選課助理的後端會送)。
  // 排課時同一輪可能呼叫兩次 schedule_tool(候選不夠再補一次),後到的整組取代前一組
  // —— 兩組的「方案 1」是不同東西,疊在一起會出現兩個方案 1,使用者無從分辨。
  const plans = ref<SchedulePlan[]>([]);

  // --- 等待狀態列 ---------------------------------------------------------
  const statusText = ref(""); // 後端 status 事件的最新一句;開始吐字後清掉
  // 累積版，給展開式「思考過程」面板用——跟 statusText 不同，不會被清掉，
  // 只會一直往後 push，讓使用者可以回頭看完整的搜尋過程（不是每支後端都會送
  // status 事件；空陣列時呼叫端應該直接不顯示面板）。
  const statusLog = ref<string[]>([]);

  // --- 進度清單(政大 AI 助手)---------------------------------------------
  // 依到達順序混排「說明行」(status 事件)與「動作區塊」(step 事件 kind=group),
  // 區塊底下的頁面列(kind=row)依 group_id 歸屬、依 id 更新。排課系統的後端不送 step/
  // meta/sources/slow,這些保持空的,Chat.vue 不受影響。
  const timeline = ref<ProgressItem[]>([]);
  const meta = ref<ChatMeta | null>(null);
  const sources = ref<SourcesPayload | null>(null);
  const slowNotice = ref("");
  // 答完之後後端建議的下一個問題(只有政大 AI 助手問近期公告時會送)
  const suggestions = ref<string[]>([]);
  // 選課助理後端的 validation 事件:答案經課程資料核對後被更正或換掉時的說明(通過時不送)
  const validationNote = ref("");
  let seq = 0;
  const nextId = () => `n${++seq}`;

  // --- 回答過程(選課助理)-------------------------------------------------
  // 連線階段的句子 + 後端 progress / search 事件,依到達順序排,給 Chat.vue 的思考記錄。
  // 第一行在送出當下就有,不等後端。
  const thoughts = ref<ThoughtLine[]>([{ id: nextId(), kind: "text", stage: "connecting", text: CONNECT_TEXT.connecting }]);
  const stage = ref<ProgressStage>("connecting");
  let etaSec: number | null = null;
  let courseTool = false;
  // 排隊中:前面還有幾人(後端 queue 事件);沒在排隊是 null。輪到時清掉
  const queueAhead = ref<number | null>(null);
  // 預計輪到的時間點(毫秒),只提前不延後;沒有預估是 null
  let queueDue: number | null = null;
  // 上一則訊息的時間(任何 type 都算;keepalive 不算,它不進 onmessage);太久沒有新訊息時 phase 改成輪播等待語
  const lastEventAt = ref(Date.now());
  // 收過 progress 就不再用舊的 status 句(同一個工具兩邊都會送,疊在一起是重複的)
  const hasProgress = ref(false);
  const gotMessage = ref(false);
  const pushThought = (st: ProgressStage, text: string) => {
    stage.value = st;
    lastEventAt.value = Date.now();
    thoughts.value.push({ id: nextId(), kind: "text", stage: st, text });
  };
  // 量測:送出到第一個後端事件、第一句進度、第一個答案字,答完時印在 console
  const timer = createTimer(() => performance.now());

  const pushNote = (text: string) => {
    const last = timeline.value[timeline.value.length - 1];
    if (last && last.type === "note" && last.text === text) return; // 連續重複的說明行略過
    timeline.value.push({ type: "note", id: nextId(), text });
  };

  const findGroup = (id: string): ProgressGroup | undefined =>
    timeline.value.find((i): i is ProgressGroup => i.type === "group" && i.id === id);

  const applyStep = (p: any) => {
    if (p.kind === "group") {
      const g = findGroup(p.id);
      if (!g) {
        timeline.value.push({ type: "group", id: p.id, verb: p.verb, title: p.title, phase: p.phase, seconds: p.seconds ?? null, rows: [] });
      } else {
        g.title = p.title;
        g.phase = p.phase;
        g.seconds = p.seconds ?? null;
      }
    } else if (p.kind === "row") {
      const g = findGroup(p.group_id);
      if (!g) return; // 屬於不認得的區塊(理論上不會發生):略過,不要讓整個串流壞掉
      const row: ProgressRow = {
        id: p.id, groupId: p.group_id, phase: p.phase, host: p.host ?? "", siteName: p.site_name ?? "", title: p.title ?? "",
        url: p.url ?? "", state: p.state ?? "snapshot", label: p.label ?? "", time: p.time ?? "", checked: p.checked ?? null,
        cached: !!p.cached, ageMin: p.age_min ?? null, seconds: p.seconds ?? null, tlsUnverified: !!p.tls_unverified, rowKind: p.row_kind ?? "page",
      };
      const i = g.rows.findIndex((r) => r.id === row.id);
      if (i >= 0) g.rows[i] = row;
      else g.rows.push(row);
    }
  };
  const errorMessage = ref("");
  const errorDetail = ref("");
  // 這次回答的 request id(選課助理後端 SSE 的 meta 事件,出錯時也會再帶一次),出錯時顯示;
  // 維運用它在 log 找同一個請求。政大 AI 助手的後端不送,保持 null。
  const requestId = ref<string | null>(null);
  /**
   * 這次串流怎麼結束的,隨 onFinish 一起交給呼叫端。
   * 只有收到 SPECIAL_END_TOKEN 才算 complete;連線中斷(例如後端重啟)是 error,
   * 使用者按停止是 stopped。選課助理據此決定課表要以後端為準,還是先檢查後端是否重啟過。
   */
  let ended: ChatEnd = "stopped";
  // 使用者按下停止(或連線斷了)而且完全沒有輸出。要有明確收尾,
  // 否則畫面停在 loading dots,看起來還在跑。
  const aborted = ref(false);
  const finished = ref(false);
  const startedAt = Date.now();
  const startedAtText = new Date(startedAt).toLocaleTimeString();
  const elapsedMs = ref(0);

  let ticker: ReturnType<typeof setInterval> | undefined = setInterval(() => {
    elapsedMs.value = Date.now() - startedAt;
  }, 1000);

  /** 停錶並補記最後一次,否則畫面會定格在最後一次 tick(最多差 1 秒)。 */
  const stopTicker = () => {
    if (ticker) {
      clearInterval(ticker);
      ticker = undefined;
    }
    elapsedMs.value = Date.now() - startedAt;
  };
  onUnmounted(stopTicker);

  const elapsedText = computed(() => {
    const total = Math.floor(elapsedMs.value / 1000);
    const min = Math.floor(total / 60);
    const sec = total % 60;
    return min ? `${min}m${String(sec).padStart(2, "0")}s` : `${sec}s`;
  });

  /** 現在在做什麼。開始吐字就是整理回覆;否則看清單最後一項(跑到一半的區塊優先),再退回舊的 status 句。 */
  // 最新一句真的進度(不含等待語),給螢幕報讀器:倒數與輪播不念
  const lastThoughtText = computed(() => {
    for (let i = thoughts.value.length - 1; i >= 0; i--) {
      const t = thoughts.value[i];
      if (t.kind === "text") return displayText(t.stage, t.text);
    }
    return null;
  });

  const phase = computed(() => {
    const last = timeline.value[timeline.value.length - 1];
    // 現在時間用 startedAt + elapsedMs(每秒更新一次),輪播才會跟著重算
    const idleMs = Math.max(0, startedAt + elapsedMs.value - lastEventAt.value);
    return pickPhase({
      answering: output.value.length > 0 || draft.value.length > 0,
      runningGroup: last && last.type === "group" && last.phase === "start" ? `${VERB_LABEL[last.verb] ?? last.verb}：${last.title}` : null,
      lastNote: last && last.type === "note" ? last.text : null,
      statusText: statusText.value,
      lastThought: lastThoughtText.value,
      waiting: waitingFor({
        hasProgress: hasProgress.value, gotMessage: gotMessage.value, stage: stage.value, idleMs, etaSec, courseTool,
        queueAhead: queueAhead.value,
        // elapsedMs 只是讓這裡每秒重算;剩幾秒用當下時間,不會多算最多 1 秒
        queueLeftSec: queueLeftSec(queueDue, Date.now()),
      }),
    });
  });

  // 用 URLSearchParams 組 query:問題裡的 &、#、+、空白都會被正確編碼
  const query = new URLSearchParams({
    question: options.input,
    session_id: options.sessionId,
  });
  // 一律明確傳 live:後端沒收到參數時預設是「只看 LIVE_FETCH」(沒設就不查),前端開關的預設「開」要靠這裡傳出去
  if (options.live !== undefined) query.set("live", options.live ? "on" : "off");

  // 刻意不用 @vueuse/core 的 useEventSource:它把每則 SSE 訊息存進一個 Vue
  // ref 再靠 watch(data, ...) 分派——但 Vue 的 ref setter 會先做
  // hasChanged(newValue, oldValue) 檢查，兩則訊息的原始字串「完全相同」時會
  // 直接跳過、不觸發任何 watcher。逐 token 串流很容易連續兩個 token 剛好是
  // 同一個字元（例如分機號碼「62275」中間那兩個連續的 "2"），這時第二個
  // token 對應的 SSE payload 跟前一個逐位元組相同，會被 Vue 悄悄吞掉、永遠
  // 不會被加進 output——這正是分機號碼位數少一碼的成因（62275 顯示成
  // 6275）。改用原生 EventSource、在 onmessage callback 裡直接同步處理，
  // 每一則訊息都保證被處理恰好一次，不管內容是否跟前一則相同。
  let es: EventSource | null = null;
  let closed = false;

  const close = () => {
    if (closed) return; // 保證 onFinish 只呼叫一次,即使 close() 被多個路徑觸發
    closed = true;
    es?.close();
    es = null;
    canStop.value = false;
    finished.value = true;
    stopTicker();
    timer.mark("totalMs");
    // 不含問題原文;request id 讓維運對得上後端 log 的同一題
    console.info("[answer-timing]", { ...timer.timing, ended, requestId: requestId.value });
    if (!output.value && !errorMessage.value) aborted.value = true;
    // 一律通知呼叫端。按下停止時 output 還是空的,也要 emit,
    // 否則呼叫端的 chatting 停在 true,輸入框再也解不開。
    options.onFinish?.({
      input: options.input,
      output: output.value,
      time: new Date(),
      ended,
    });
  };

  const handleMessage = (value: string) => {
    if (!value) return;
    const payload = JSON.parse(value);
    timer.mark("firstEventMs");
    gotMessage.value = true;
    lastEventAt.value = Date.now();
    // 側通道事件一律帶 type 且沒有 data 欄位。不認得的 type 必須在這裡就 return:
    // 否則 payload.data 是 undefined,會被下面的 += 串成字面上的 "undefined"。
    if (payload.type) {
      if (payload.type === "courses") {
        candidates.value.push(...(payload.courses ?? []));
      } else if (payload.type === "plans") {
        plans.value = payload.plans ?? [];
      } else if (payload.type === "status") {
        if (payload.text) {
          timer.mark("firstProgressMs");
          statusLog.value.push(payload.text);
        }
        if (!hasProgress.value) {
          statusText.value = payload.text ?? "";
          if (payload.text) pushNote(payload.text);
        }
      } else if (payload.type === "progress") {
        const p = parseProgress(payload);
        if (p) {
          hasProgress.value = true;
          timer.mark("firstProgressMs");
          etaSec = p.stage === "warming" ? p.etaSec : null;
          courseTool = p.course;
          pushThought(p.stage, p.text);
          pushNote(displayText(p.stage, p.text));
        }
      } else if (payload.type === "queue") {
        // Brain 名額滿了在排隊:狀態列倒數;人數變了才記進思考記錄,每 15 秒的重送只更新秒數
        const q = parseQueue(payload);
        if (q?.started) {
          if (queueAhead.value !== null) {
            queueAhead.value = null;
            queueDue = null;
            pushThought("received", QUEUE_STARTED_TEXT);
          }
        } else if (q) {
          const now = Date.now();
          queueDue = queueDeadline(queueDue, now, q.etaSec);
          if (queueAhead.value !== q.ahead) pushThought("queued", queueText(q.ahead, queueLeftSec(queueDue, now)));
          else stage.value = "queued";
          queueAhead.value = q.ahead;
        }
      } else if (payload.type === "search") {
        const search = parseSearch(payload);
        if (search) {
          thoughts.value.push({ id: nextId(), kind: "search", search });
        }
      } else if (payload.type === "meta") {
        // 兩個後端都送 meta:選課助理只帶 request_id,政大 AI 助手帶查現場的狀態
        if (validRequestId(payload.request_id)) requestId.value = payload.request_id;
        if (stage.value === "connecting") pushThought("received", CONNECT_TEXT.received);
        meta.value = { live: !!payload.live, liveAvailable: payload.live_available !== false, snapshotDate: payload.snapshot_date ?? "" };
      } else if (payload.type === "step") {
        applyStep(payload);
      } else if (payload.type === "sources") {
        sources.value = { live: !!payload.live, snapshotDate: payload.snapshot_date ?? "", groups: (payload.groups ?? []).map((g: any) => ({
          host: g.host, name: g.name,
          items: (g.items ?? []).map((it: any) => ({
            title: it.title, kind: it.kind, url: it.url ?? "", state: it.state, label: it.label, checked: it.checked ?? null, time: it.time ?? "",
            cached: !!it.cached, ageMin: it.age_min ?? null, tlsUnverified: !!it.tls_unverified,
          })),
        })) };
      } else if (payload.type === "suggestions") {
        suggestions.value = (payload.items ?? []).filter((q: unknown): q is string => typeof q === "string" && q.length > 0);
      } else if (payload.type === "validation") {
        // 選課助理後端核對課號與課程屬性後,更正或換掉了答案(送來的文字已經是更正後的版本)。
        // message 是後端寫好、可以直接顯示的一句話;不是字串就不顯示。
        if (typeof payload.message === "string") validationNote.value = payload.message;
      } else if (payload.type === "answer_delta") {
        const next = applyDelta({ output: output.value, draft: draft.value }, payload.text);
        if (next.draft !== draft.value) {
          // 開始出現答案字 = 首字;狀態句與等待提示退場(同一般文字)
          timer.mark("firstTokenMs");
          statusText.value = "";
          slowNotice.value = "";
          draft.value = next.draft;
        }
      } else if (payload.type === "answer_retract") {
        if (draft.value) pushThought("note", "剛才的草稿還要再查資料，先收回");
        draft.value = applyRetract({ output: output.value, draft: draft.value }).draft;
      } else if (payload.type === "slow") {
        slowNotice.value = payload.text ?? "";
      } else if (payload.type === "reset") {
        // 後端判定剛才那份已經打完的答案不夠完整，要重新生成一份。
        // 已經打出來的字不是白費——搬進思考記錄留個痕跡，而不是憑空消失。顯示的字不帶內部名稱。
        statusLog.value.push("初版答案不夠完整，重新整理中");
        pushNote("答案不夠完整，重新生成");
        output.value = "";
      }
      return;
    }
    // 帶 error 的 payload 是後端的例外回報。刻意不併進 output。
    if (payload.error) {
      outputError.value = true;
      draft.value = ""; // 草稿沒經過完整核對,出錯時不能留在畫面上
      errorMessage.value = payload.data ?? "助理處理這一題時出了問題。";
      // 後端只送例外類別名稱,不送訊息原文
      errorDetail.value = String(payload.error);
      if (validRequestId(payload.request_id)) requestId.value = payload.request_id;
      return;
    }
    const token = payload.data;
    if (token === "SPECIAL_END_TOKEN") {
      ended = "complete";
      close();
    } else {
      // 開始吐字 = 上一個工具跑完了,狀態句該退場
      timer.mark("firstTokenMs");
      statusText.value = "";
      slowNotice.value = ""; // 等待提示只在還沒有答案時有意義
      const next = applyText({ output: output.value, draft: draft.value }, token);
      output.value = next.output;
      draft.value = next.draft;
    }
  };

  es = new EventSource(`${endpoint}?${query}`);
  es.onopen = () => {
    canStop.value = true;
    if (stage.value === "connecting") {
      lastEventAt.value = Date.now();
      thoughts.value.push({ id: nextId(), kind: "text", stage: "connecting", text: CONNECT_TEXT.open });
    }
  };
  es.onmessage = (e) => handleMessage(e.data);
  es.onerror = (err) => {
    if (closed) return; // 正常關閉(SPECIAL_END_TOKEN/使用者按停止)後瀏覽器可能還會多送一次 error,略過
    ended = "error";
    outputError.value = true;
    draft.value = ""; // 連線中斷:草稿沒有核對完
    errorMessage.value = "連線中斷，無法取得回覆。";
    // EventSource 的錯誤事件不帶訊息(它是 Event 不是 Error),只能報事件型別。
    errorDetail.value = `EventSource 事件：${(err as Event).type}`;
    options.onError?.();
    close();
  };

  // 元件卸載(按「新對話」清掉對話)時關掉連線,而且不呼叫 onFinish —— 呼叫端自己收尾。
  // 原生 EventSource 不會跟著元件消失:不關的話串流在背景跑完,後端白做工,onFinish
  // 還會打到一個已經清空的畫面。先前用的 useEventSource 會在卸載時自動關,這裡補回同樣的行為。
  // 頁面之間切換不會走到這裡:App.vue 用 KeepAlive,切走只是停用,不是卸載。
  onUnmounted(() => {
    closed = true;
    es?.close();
    es = null;
  });

  return {
    output,
    canStop,
    outputError,
    candidates,
    plans,
    statusText,
    statusLog,
    thoughts,
    queueAhead,
    lastThoughtText,
    timeline,
    meta,
    sources,
    slowNotice,
    suggestions,
    validationNote,
    draft,
    errorMessage,
    errorDetail,
    requestId,
    aborted,
    finished,
    startedAtText,
    elapsedText,
    phase,
    close,
  };
}
