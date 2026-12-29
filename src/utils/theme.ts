import { ref } from "vue";
import { ipcRenderer } from "electron";
import { usePreferredDark } from "@vueuse/core";

export type ThemeMode = "system" | "light" | "dark";

// 当前是否为黑夜，由主进程的外观设置决定，跟随系统时会自动变化
export const isDark = usePreferredDark();

// 选择的外观，保存在主进程
export const themeMode = ref<ThemeMode>("dark");
ipcRenderer.invoke("get-theme").then((mode: ThemeMode) => (themeMode.value = mode));

export const setThemeMode = (mode: ThemeMode) => {
  themeMode.value = mode;
  ipcRenderer.invoke("set-theme", mode).catch((error) => console.error("保存外观失败", error));
};
