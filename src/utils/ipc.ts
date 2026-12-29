import { ipcRenderer } from "electron";
import { onBeforeUnmount } from "vue";

/**
 * 在组件中监听主进程消息，组件卸载时自动移除，避免每次进入页面都重复注册
 * @param channel
 * @param listener
 */
export const useIpcOn = (channel: string, listener: (event: any, ...args: any[]) => void) => {
  ipcRenderer.on(channel, listener);
  onBeforeUnmount(() => {
    ipcRenderer.removeListener(channel, listener);
  });
};
