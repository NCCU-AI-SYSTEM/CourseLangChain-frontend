/**
 * routes.ts 的測試:每一區的路由表(哪個路徑顯示哪一頁、舊網址導到哪裡)。
 * pnpm test 會跑;單獨跑:pnpm exec tsx src/router/routes.test.ts
 */
import type { RouteRecordRaw } from "vue-router";
import { resolveSite } from "../utils/siteArea";
import { buildRoutes } from "./routes";

let pass = 0;
let fail = 0;
function check(cond: boolean, name: string) {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    fail++;
    console.log(`  ✗ ${name}`);
  }
}
const at = (hostname: string) => buildRoutes(resolveSite({ protocol: "https:", hostname, port: "" }));
const find = (routes: RouteRecordRaw[], path: string) => routes.find((r) => r.path === path);
const nameAt = (routes: RouteRecordRaw[], path: string) => find(routes, path)?.name;
const redirectAt = (routes: RouteRecordRaw[], path: string) => find(routes, path)?.redirect;
const externalAt = (routes: RouteRecordRaw[], path: string) => find(routes, path)?.meta?.externalTo;
const hasNotFound = (routes: RouteRecordRaw[]) => nameAt(routes, "/:pathMatch(.*)*") === "not-found";

for (const host of ["example.org", "localhost", "127.0.0.1"]) {
  console.log(`[主網域 ${host}:路由照舊]`);
  const r = at(host);
  check(nameAt(r, "/") === "landing", "/ 是首頁");
  check(nameAt(r, "/schedule") === "schedule", "/schedule 是選課助理");
  check(nameAt(r, "/assistant") === "assistant", "/assistant 是 AI 助手");
  check(hasNotFound(r), "其他路徑是找不到頁面");
}

console.log("[course 子網域]");
{
  const r = at("course.example.org");
  check(nameAt(r, "/") === "schedule", "/ 直接是選課助理");
  check(find(r, "/")?.meta?.title === "政大選課助理", "分頁標題是政大選課助理");
  check(redirectAt(r, "/schedule") === "/", "舊的 /schedule 導到 /(同一個 origin,課表還在)");
  check(externalAt(r, "/assistant") === "https://docs.example.org/", "舊的 /assistant 導到 docs 子網域");
  check(!r.some((x) => x.name === "landing"), "沒有首頁(首頁在主網域)");
  check(hasNotFound(r), "其他路徑是找不到頁面");
}

console.log("[docs 子網域]");
{
  const r = at("docs.example.org");
  check(nameAt(r, "/") === "assistant", "/ 直接是 AI 助手");
  check(find(r, "/")?.meta?.title === "政大 AI 助手", "分頁標題是政大 AI 助手");
  check(redirectAt(r, "/assistant") === "/", "舊的 /assistant 導到 /");
  check(externalAt(r, "/schedule") === "https://course.example.org/", "舊的 /schedule 導到 course 子網域");
  check(!r.some((x) => x.name === "landing"), "沒有首頁(首頁在主網域)");
  check(hasNotFound(r), "其他路徑是找不到頁面");
}

for (const host of ["example.org", "course.example.org", "docs.example.org"]) {
  check(nameAt(at(host), "/admin") === "admin", `${host} 有隱藏的 /admin 後台`);
}

console.log(`\n結果:${pass} passed, ${fail} failed`);
if (fail) throw new Error(`${fail} 項失敗`);
