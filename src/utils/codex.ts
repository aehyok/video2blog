import { ipcRenderer } from "electron";
import { onBeforeUnmount, reactive, ref } from "vue";

/**
 * 调用本机的codex生成内容，离开页面时自动停止
 */
export const useCodex = () => {
  const codexStatus = reactive({ ready: false, text: "正在检查..." });
  const generating = ref(false);

  const checkCodex = async () => {
    Object.assign(codexStatus, { ready: false, text: "正在检查..." });
    Object.assign(codexStatus, await ipcRenderer.invoke("codex-status"));
  };

  /**
   * @param type article：字幕转换为文章，rewrite：改写选中的内容
   * @returns 生成的内容，被停止时返回null
   */
  const generateByCodex = async (
    type: "article" | "rewrite",
    prompt: string,
    content: string
  ): Promise<string | null> => {
    generating.value = true;
    try {
      const result = await ipcRenderer.invoke("codex-generate", type, prompt, content);
      if (result.error) {
        throw new Error(result.error);
      }
      return result.cancelled ? null : result.text;
    } finally {
      generating.value = false;
    }
  };

  const cancelCodex = () => ipcRenderer.send("codex-cancel");

  onBeforeUnmount(() => {
    if (generating.value) {
      cancelCodex();
    }
  });

  return { codexStatus, generating, checkCodex, generateByCodex, cancelCodex };
};

/**
 * 已用时间，单位秒
 */
export const useSeconds = () => {
  const seconds = ref(0);
  let timer: ReturnType<typeof setInterval> | undefined;

  const stopSeconds = () => clearInterval(timer);
  const startSeconds = () => {
    stopSeconds();
    seconds.value = 0;
    timer = setInterval(() => seconds.value++, 1000);
  };
  onBeforeUnmount(stopSeconds);

  return { seconds, startSeconds, stopSeconds };
};
