import axios from "axios";
import { ref } from "vue";
import { API_TIMEOUT_MS } from "./scheduleApi";
import { parseDemo } from "./demoQuestions";

export { extraQuestions } from "./demoQuestions";

/**
 * 示範題(後端 GET /api/demo):後端開啟示範題快取(DEMO_CACHE=on)時才有題目,關閉時是空陣列。
 * 首頁把範例以外的題目也做成按鈕;按鈕文字就是後端回的原文,送出去才會和快取的題目一字不差。
 * 整個頁面只問一次;問不到(舊後端、網路錯誤)就當作沒有,首頁照舊。
 */
const questions = ref<string[]>([]);
let loaded: Promise<void> | null = null;

export function useDemoQuestions() {
  if (!loaded) {
    loaded = axios
      .get("/api/demo", { timeout: API_TIMEOUT_MS })
      .then((res) => {
        questions.value = parseDemo(res.data);
      })
      .catch(() => {
        questions.value = [];
      });
  }
  return { questions };
}
