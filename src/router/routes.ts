import type { RouteComponent, RouteRecordRaw } from "vue-router";
import type { Site } from "../utils/siteArea";

/**
 * 各區的路由表(哪一區見 utils/siteArea):
 *   主網域、localhost、IP:/ 首頁,/schedule、/assistant 照舊
 *   course.<base>:/ 是選課助理;舊的 /schedule 導到 /,/assistant 導到 docs 子網域
 *   docs.<base>:/ 是 AI 助手;舊的 /assistant 導到 /,/schedule 導到 course 子網域
 *
 * 跨子網域的導向寫在 meta.externalTo,由 router/index.ts 的 beforeEach 換整頁網址;
 * 這裡只產生資料,才能在 node 裡測試。
 */
declare module "vue-router" {
  interface RouteMeta {
    title?: string;
    /** 進到這個路徑就整頁換到這個網址(另一個子網域) */
    externalTo?: string;
  }
}

const Landing = () => import("../pages/Landing.vue");
const ScheduleApp = () => import("../pages/ScheduleApp.vue");
const AssistantApp = () => import("../pages/AssistantApp.vue");
const NotFound = () => import("../pages/NotFound.vue");
const AdminApp = () => import("../pages/admin/AdminApp.vue");
// 跨子網域的路由不會真的渲染(beforeEach 先換掉整頁),但 vue-router 要求每條路由都有元件
const Leaving: RouteComponent = { render: () => null };

const SCHEDULE_TITLE = "政大選課助理";
const ASSISTANT_TITLE = "政大 AI 助手";

const notFound: RouteRecordRaw = {
  // 打錯網址不要留一片空白:說清楚找不到,給一個回首頁的按鈕
  path: "/:pathMatch(.*)*",
  name: "not-found",
  component: NotFound,
  meta: { title: "找不到這個頁面" },
};

// 後台:隱藏路由,不從任何地方連過來;資料要 ADMIN_TOKEN 才拿得到(後端驗證)
const adminRoute: RouteRecordRaw = { path: "/admin", name: "admin", component: AdminApp, meta: { title: "後台" } };

const leaveTo = (path: string, url: string): RouteRecordRaw => ({
  path,
  component: Leaving,
  meta: { externalTo: url },
});

export function buildRoutes(site: Site): RouteRecordRaw[] {
  if (site.area === "course") {
    return [
      { path: "/", name: "schedule", component: ScheduleApp, meta: { title: SCHEDULE_TITLE } },
      { path: "/schedule", redirect: "/" },
      leaveTo("/assistant", site.links.assistant),
      adminRoute,
      notFound,
    ];
  }
  if (site.area === "docs") {
    return [
      { path: "/", name: "assistant", component: AssistantApp, meta: { title: ASSISTANT_TITLE } },
      { path: "/assistant", redirect: "/" },
      leaveTo("/schedule", site.links.schedule),
      adminRoute,
      notFound,
    ];
  }
  return [
    { path: "/", name: "landing", component: Landing, meta: { title: "政大小幫手" } },
    { path: "/schedule", name: "schedule", component: ScheduleApp, meta: { title: SCHEDULE_TITLE } },
    { path: "/assistant", name: "assistant", component: AssistantApp, meta: { title: ASSISTANT_TITLE } },
    adminRoute,
    notFound,
  ];
}
