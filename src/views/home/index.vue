<template>
  <div class="page">
    <header class="window-bar">
      <button class="icon-button" title="返回" aria-label="返回" @click="router.back()"><ChevronLeft :size="20" /></button>
      <button
        class="icon-button"
        :class="{ active: showSource }"
        :title="showSource ? '隐藏字幕' : '显示字幕'"
        :aria-label="showSource ? '隐藏字幕' : '显示字幕'"
        @click="showSource = !showSource"
      >
        <PanelLeft :size="17" />
      </button>
      <input v-model="outputTitle" class="title" placeholder="请输入标题" aria-label="标题" />
      <span v-if="isDirty" class="dirty">未保存</span>
      <div class="bar-space"></div>
      <!-- 阻止按钮获取焦点，点击时保留编辑器中选中的内容 -->
      <div class="bar-group" @mousedown.prevent>
        <n-button size="small" quaternary title="先选中要改写的文字" @click="rewriteClick">
          <template #icon><Sparkles :size="15" /></template>
          AI改写
        </n-button>
        <n-button size="small" quaternary title="先选中带有时间区间的标题" @click="getImageClick">
          <template #icon><ImagePlus :size="15" /></template>
          获取图片
        </n-button>
      </div>
      <ThemeButton />
      <SettingButton />
      <n-button size="small" type="primary" :disabled="!isDirty" title="Ctrl/⌘ + S" @click="saveClick">保存</n-button>
    </header>
    <div class="content">
      <section v-show="showSource" class="source" :style="{ width: `${sourceWidth}px` }">
        <div class="source-header">
          <span class="source-title">字幕</span>
          <n-button size="tiny" quaternary @click="importSubtitleClick">导入字幕</n-button>
          <n-button size="tiny" secondary type="primary" :disabled="!outputSource.trim()" @click="state.showPromptModal = true">生成文章</n-button>
        </div>
        <n-input
          v-model:value="outputSource"
          type="textarea"
          class="source-body"
          :resizable="false"
          :theme-overrides="plainInput"
          placeholder="还没有字幕，可以点击“导入字幕”选择字幕文件，或者直接粘贴到这里。没有字幕文件时，可以用通义听悟（tongyi.aliyun.com/efficiency/home）等工具生成。"
          @contextmenu="onContextMenu($event, 'textarea')"
        />
      </section>
      <div
        v-show="showSource"
        class="divider"
        title="拖动调整宽度，双击恢复默认"
        @pointerdown="dividerDown"
        @pointermove="dividerMove"
        @dblclick="sourceWidth = DEFAULT_SOURCE_WIDTH"
      ></div>
      <MdEditor
        v-model="outputTarget"
        :theme="isDark ? 'dark' : 'light'"
        ref="target"
        class="target"
        placeholder="点击字幕上方的“生成文章”，或者直接在这里编写（右侧区域为预览区）..."
        @contextmenu="onContextMenu($event, 'editor')"
      />
    </div>
  </div>

  <!-----字幕转换为文章----->
  <PromptModal
    v-model:showPromptModal="state.showPromptModal"
    :subtitles="outputSource"
    :hasArticle="!!outputTarget"
    @generated="articleGenerated"
  />

  <AIModal
    v-model:showAIModal="state.showAIModal"
    select-code="rewrite-ai"
    :select-input="state.selectInput"
    :target="target"
  />

  <!-----时间区间图片弹窗选择----->
  <ImageListModal
    :target="target"
    v-model:showImageModal="state.showImageModal"
    :videoData="state.currentVideoData"
    :everyStartTime="state.everyStartTime"
    :everyEndTime="state.everyEndTime"
    @resetToken="resetToken"
  />

  <!-----墨滴平台扫码确认身份------>
  <QrcodeModal
    v-model:showQrCodeModal="state.showQrCodeModal"
    :qrCodeUrl="state.qrCodeUrl"
  />

  <context-menu v-model:show="state.showMenu" :options="state.menuOptions">
    <context-menu-item
      v-for="item in state.menuList"
      :key="item.label"
      :label="item.label"
      :disabled="item.disabled"
      @click="item.onClick"
    />
  </context-menu>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { ipcRenderer } from "electron";
import { NButton, NInput, useDialog, useMessage } from "naive-ui";
import { ChevronLeft, ImagePlus, PanelLeft, Sparkles } from "lucide-vue-next";
import { ContextMenu, ContextMenuItem } from "@imengyu/vue3-context-menu";
import "@imengyu/vue3-context-menu/lib/vue3-context-menu.css";
import { get, run } from "@/sqlite3.ts";
import { useEventListener, useStorage } from "@vueuse/core";
import { MdEditor } from "md-editor-v3";
import "md-editor-v3/lib/style.css";
import { createQrCode, checkLogin } from "@/utils/request";
import { useIpcOn } from "@/utils/ipc";
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router";
import SettingButton from "./components/setting-button.vue";
import ThemeButton from "./components/theme-button.vue";
import { isDark } from "@/utils/theme";

const QrcodeModal = defineAsyncComponent(() => import("./components/qrcode-modal.vue"));
const ImageListModal = defineAsyncComponent(() => import("./components/imagelist-modal.vue"));
const AIModal = defineAsyncComponent(() => import("./components/ai-modal.vue"));
const PromptModal = defineAsyncComponent(() => import("./components/prompt-modal.vue"));

const route = useRoute();
const router = useRouter();
const dialog = useDialog();
const message = useMessage();
const cacheState: any = useStorage("token", {});

// 字幕栏的宽度和是否显示，记住上一次的选择
const DEFAULT_SOURCE_WIDTH = 340;
const showSource = useStorage("show-source", true);
const sourceWidth = useStorage("source-width", DEFAULT_SOURCE_WIDTH);

const dividerDown = (event: PointerEvent) => {
  event.preventDefault();
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
};

const dividerMove = (event: PointerEvent) => {
  if ((event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId)) {
    // 限制范围，两侧都保留足够的宽度
    sourceWidth.value = Math.round(Math.min(Math.max(event.clientX, 260), 560));
  }
};

// 字幕作为侧边栏显示，不需要输入框的边框和背景
const plainInput = {
  color: "transparent",
  colorFocus: "transparent",
  border: "none",
  borderHover: "none",
  borderFocus: "none",
  boxShadowFocus: "none",
};

const target = ref<any>(null);
const intervalId = ref<any>();
const outputSource = ref("");
const outputTarget = ref("");
const outputTitle = ref("");
// 数据库中已经保存的内容，用来判断是否有修改
const saved = reactive({ title: "", source: "", target: "" });

const state = reactive<any>({
  menuList: [],
  showMenu: false,
  showImageModal: false,
  showPromptModal: false,
  showAIModal: false,
  selectInput: "",
  qrCodeUrl: "",
  sceneStr: "",
  showQrCodeModal: false,
  currentVideoData: {},
  everyStartTime: "",
  everyEndTime: "",
  menuOptions: {
    zIndex: 3,
    minWidth: 160,
    x: 500,
    y: 200,
    theme: "mac",
  },
});

const isDirty = computed(
  () =>
    !!state.currentVideoData.Id &&
    (outputTitle.value !== saved.title ||
      outputSource.value !== saved.source ||
      outputTarget.value !== saved.target)
);

const setSaved = () => {
  Object.assign(saved, {
    title: outputTitle.value,
    source: outputSource.value,
    target: outputTarget.value,
  });
};

onMounted(async () => {
  const row: any = await get(`select * from ParsingVideo where Id = ? and Env = ?`, [
    route.query.id,
    import.meta.env.MODE,
  ]);
  if (!row) {
    message.error("没有找到该视频的记录");
    return;
  }
  // 之前没有字幕的记录，保存的是一段提示文字
  outputSource.value = row.SourceSubtitles?.startsWith("此视频无字幕文件") ? "" : row.SourceSubtitles ?? "";
  outputTarget.value = row.TargetSubtitles ?? "";
  outputTitle.value = row.Title ?? "";
  setSaved();
  state.currentVideoData = row;
});

/**
 * 保存标题、字幕和文章
 * @returns 是否保存成功
 */
const saveClick = async () => {
  if (!outputTitle.value.trim()) {
    message.warning("标题不能为空");
    return false;
  }
  const values = { title: outputTitle.value, source: outputSource.value, target: outputTarget.value };
  try {
    await run(
      `UPDATE ParsingVideo SET Title = $1, SourceSubtitles = $2, TargetSubtitles = $3 WHERE Id = $4`,
      [values.title, values.source, values.target, state.currentVideoData.Id]
    );
  } catch (error: any) {
    message.error(`保存失败：${error?.message ?? error}`);
    return false;
  }
  Object.assign(saved, values);
  message.success("保存成功");
  return true;
};

useEventListener(window, "keydown", (event: KeyboardEvent) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    if (isDirty.value) {
      saveClick();
    }
  }
});

// 关闭或刷新窗口时，由主进程弹窗确认
useEventListener(window, "beforeunload", (event: BeforeUnloadEvent) => {
  if (isDirty.value) {
    event.preventDefault();
    event.returnValue = "";
  }
});

onBeforeRouteLeave(() => {
  if (!isDirty.value) {
    return true;
  }
  return new Promise<boolean>((resolve) => {
    const stay = () => resolve(false);
    dialog.warning({
      title: "有未保存的内容",
      content: "返回之前是否保存修改？",
      positiveText: "保存并返回",
      negativeText: "不保存",
      onPositiveClick: async () => resolve(await saveClick()),
      onNegativeClick: () => resolve(true),
      onClose: stay,
      onMaskClick: stay,
      onEsc: stay,
    });
  });
});

const importSubtitleClick = async () => {
  const result = await ipcRenderer.invoke("read-subtitle");
  if (!result) {
    return;
  }
  if (result.error) {
    message.error(result.error);
    return;
  }
  if (!outputSource.value.trim()) {
    outputSource.value = result.text;
    return;
  }
  dialog.warning({
    title: "替换已有字幕",
    content: "左侧已经有字幕内容，是否替换为选择的字幕文件？",
    positiveText: "替换",
    negativeText: "取消",
    onPositiveClick: () => {
      outputSource.value = result.text;
    },
  });
};

const articleGenerated = (text: string) => {
  outputTarget.value = text;
  message.success("文章已生成，确认无误后请点击右上角保存");
};

const rewriteClick = () => {
  const text = target.value.getSelectedText();
  if (!text.trim()) {
    message.warning("请先在文章中选中要改写的文字");
    return;
  }
  state.selectInput = text;
  state.showAIModal = true;
};

/**
 * 获取选中内容中的时间区间，例如 (00:00:00.000 - 00:01:00.000)
 */
const getTimeRange = () =>
  /(\d{2}:\d{2}:\d{2}[.,-]\d{3}) .* (\d{2}:\d{2}:\d{2}[.,-]\d{3})/.exec(target.value.getSelectedText());

const getImageClick = async () => {
  const match = getTimeRange();
  if (!match) {
    message.warning("请先在文章中选中带有时间区间的标题");
    return;
  }
  state.everyStartTime = match[1];
  state.everyEndTime = match[2];
  await showImageOrLogin();
};

/**
 * 右键菜单，和面板顶部的按钮功能一致
 * @param type 类型： textarea（左侧字幕）, editor（右侧文章）
 */
const onContextMenu = (e: MouseEvent, type: "textarea" | "editor") => {
  e.preventDefault();
  state.menuList =
    type === "textarea"
      ? [
          { label: "生成文章", disabled: !outputSource.value.trim(), onClick: () => (state.showPromptModal = true) },
          { label: "导入字幕", onClick: importSubtitleClick },
        ]
      : [
          { label: "AI改写", disabled: !target.value.getSelectedText().trim(), onClick: rewriteClick },
          { label: "获取图片", disabled: !getTimeRange(), onClick: getImageClick },
        ];
  state.menuOptions.theme = isDark.value ? "mac dark" : "mac";
  state.menuOptions.x = e.x;
  state.menuOptions.y = e.y;
  state.showMenu = true;
};

/**
 * 图片上传到墨滴，没有登录时先扫码
 */
const showImageOrLogin = async () => {
  if (cacheState.value?.token) {
    state.showImageModal = true;
    return;
  }
  try {
    const result: any = await createQrCode();
    state.qrCodeUrl = result.data.data.qrCode;
    state.sceneStr = result.data.data.sceneStr;
    state.showQrCodeModal = true;
    stopCheckLogin();
    intervalId.value = setInterval(checkLoginApi, 2000);
  } catch (error: any) {
    message.error(`获取墨滴登录二维码失败：${error?.message ?? error}`);
  }
};

const resetToken = async () => {
  cacheState.value = {};
  await showImageOrLogin();
};

/**
 * 停止轮询登录状态
 */
const stopCheckLogin = () => {
  clearInterval(intervalId.value);
};

// 关闭二维码弹窗或者离开页面后，不再轮询
watch(
  () => state.showQrCodeModal,
  (show: boolean) => {
    if (!show) stopCheckLogin();
  }
);
onBeforeUnmount(stopCheckLogin);

/**
 * 检查mdnice登录状态
 */
const checkLoginApi = async () => {
  const response = await checkLogin(state.sceneStr);
  // 请求返回时弹窗可能已经被关闭
  if (response.data.data && state.showQrCodeModal) {
    stopCheckLogin();
    state.showQrCodeModal = false;
    state.showImageModal = true;
    cacheState.value = response.data.data;
  }
};

useIpcOn("reply-error", (_event, text: string) => {
  message.error(text);
});
</script>
<style scoped>
.page {
  height: 100vh;
  display: flex;
  flex-direction: column;
}

.page > .window-bar {
  padding-left: calc(var(--traffic-width) + 12px);
  border-bottom: 1px solid var(--separator);
}

/* 平时显示为标题，指向或编辑时才显示输入框 */
.title {
  /* 宽度跟随标题的长度 */
  field-sizing: content;
  flex: 0 1 auto;
  min-width: 120px;
  max-width: 560px;
  height: 28px;
  box-sizing: border-box;
  padding: 0 8px;
  border: none;
  border-radius: 6px;
  outline: none;
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  color: var(--text);
  text-overflow: ellipsis;
  background: transparent;
}

.title:hover {
  background: var(--hover-bg);
}

.title:focus {
  background: var(--control-bg);
  box-shadow: 0 0 0 2px var(--accent);
}

.dirty {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--text-secondary);
}

.bar-group {
  display: flex;
  gap: 2px;
}

.content {
  flex: 1;
  min-height: 0;
  display: flex;
}

.source {
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--sidebar-bg);
}

.source-header {
  height: 40px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px 0 16px;
}

.source-title {
  flex: 1;
  font-weight: 600;
  color: var(--text-secondary);
}

.source-body {
  flex: 1;
  min-height: 0;
  font-size: 12px;
}

.source-body :deep(.n-input__textarea-el),
.source-body :deep(.n-input__placeholder) {
  padding: 4px 16px 16px;
}

.source-body :deep(.n-input-wrapper) {
  padding: 0;
}

/* 分隔线只显示1px，可以拖动的范围更宽 */
.divider {
  position: relative;
  z-index: 1;
  width: 1px;
  flex-shrink: 0;
  background: var(--separator);
  touch-action: none;
}

.divider::after {
  content: "";
  position: absolute;
  inset: 0 -4px;
  cursor: col-resize;
}

.divider:hover {
  background: var(--accent);
}

.target {
  --md-bk-color: var(--window-bg);
  --md-border-color: var(--separator);
  --md-scrollbar-bg-color: transparent;
  flex: 1;
  min-width: 0;
  height: 100%;
  border: none;
}

/* 编辑区和预览区之间的分隔线 */
.target :deep(.md-editor-resize-operate) {
  width: 1px;
  background-color: var(--separator);
}

:deep(.md-editor-toolbar-wrapper) {
  display: none;
}

:deep(.cm-scroller) {
  background-color: var(--window-bg);
}
</style>
