import { ipcRenderer } from "electron";
import { connect } from "./sqlite3";
import { createApp } from "vue";
import "./style.css";
import App from "./App.vue";
import router from "./router";
// import '@imengyu/vue3-context-menu/lib/vue3-context-menu.css'
// import ContextMenu from '@imengyu/vue3-context-menu'

ipcRenderer.on('main-process-log', (_event, args) => {
  console.log('electron主进程日志:', ...args);
});

// macOS隐藏了系统标题栏，需要为左上角的窗口按钮预留位置
document.documentElement.classList.toggle("mac", process.platform === "darwin");

const app = createApp(App);
app.use(router);
// app.use(ContextMenu);

/**
 * 获取主进程中sqlite3数据库的本地路径，连接成功后再挂载，避免页面查询时数据库还未连接
 */
ipcRenderer
  .invoke("local-sqlite3-db")
  .then((dbPath) => connect(dbPath))
  .catch((error) => console.error("数据库连接失败", error))
  .finally(() => {
    app.mount("#app");
    // Remove Preload scripts loading
    window.postMessage({ payload: "removeLoading" }, "*");
  });
