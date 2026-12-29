<template>
  <div class="page">
    <aside class="sidebar">
      <div class="window-bar"></div>
      <nav class="nav">
        <template v-for="group in navGroups" :key="group.title">
          <div class="nav-title">{{ group.title }}</div>
          <button
            v-for="item in group.items"
            :key="item.key"
            class="nav-item"
            :class="{ active: item.key === model.filter }"
            :aria-current="item.key === model.filter"
            @click="model.filter = item.key"
          >
            <component :is="item.icon" :size="16" class="nav-icon" />
            <span class="nav-label">{{ item.label }}</span>
            <span class="nav-count">{{ item.count }}</span>
          </button>
        </template>
      </nav>
    </aside>
    <main class="main">
      <header class="window-bar">
        <div class="heading">{{ currentNav.label }}</div>
        <div class="bar-space"></div>
        <n-input v-model:value="model.keyword" clearable size="small" class="search" placeholder="搜索标题">
          <template #prefix><Search :size="14" /></template>
        </n-input>
        <n-button size="small" type="primary" @click="model.showImport = true">
          <template #icon><Plus :size="16" /></template>
          导入视频
        </n-button>
        <ThemeButton />
        <SettingButton />
        <button
          class="icon-button"
          :class="{ active: showInspector }"
          :title="showInspector ? '隐藏视频信息' : '显示视频信息'"
          :aria-label="showInspector ? '隐藏视频信息' : '显示视频信息'"
          @click="toggleInspector"
        >
          <PanelRight :size="17" />
        </button>
      </header>
      <div class="body">
        <div ref="listRef" class="list" @scroll="scrollTop = listRef!.scrollTop">
          <div
            v-for="item in filteredList"
            :key="item.Id"
            class="item"
            :class="{ 'item-select': item.Id === model.selectedId }"
            title="单击播放，双击编辑文章"
            @click="selectItemClick(item)"
            @dblclick="jumpDetail(item)"
            @contextmenu.prevent="showItemMenu($event, item)"
          >
            <div class="cover">
              <img
                v-if="item.CoverImage && !brokenCovers.has(item.Id)"
                :src="item.CoverImage"
                loading="lazy"
                @error="brokenCovers.add(item.Id)"
              />
              <Film v-else :size="28" />
              <div class="cover-actions" @click.stop @dblclick.stop>
                <button class="delete" title="删除" aria-label="删除" @click="deleteClick(item)"><Trash2 :size="14" /></button>
                <button class="edit" @click="jumpDetail(item)">编辑文章</button>
              </div>
            </div>
            <div class="item-title">{{ item.Title }}</div>
            <div class="item-info">
              <span class="dot" :class="getStatus(item).type"></span>
              <span class="item-status">{{ getStatus(item).text }} · {{ item.Platform }}</span>
              <span>{{ item.CreateTime?.slice(0, 10) }}</span>
            </div>
          </div>
          <n-empty v-if="model.loaded && !filteredList.length" class="list-empty" :description="model.list.length ? '没有符合条件的视频' : '还没有视频'">
            <template v-if="!model.list.length" #extra>
              <n-button size="small" @click="model.showImport = true">导入视频</n-button>
            </template>
          </n-empty>
        </div>
        <aside v-show="showInspector" class="inspector">
          <div class="player">
            <div v-show="model.playerState === 'ready'" id="videoPlayer"></div>
            <div v-if="model.playerState !== 'ready'" class="player-empty">{{ playerText }}</div>
          </div>
          <template v-if="currentItem">
            <div class="inspector-title">{{ currentItem.Title }}</div>
            <n-button type="primary" block @click="jumpDetail(currentItem)">编辑文章</n-button>
            <dl class="info">
              <dt>文章</dt>
              <dd><span class="dot" :class="{ success: currentItem.HasArticle }"></span>{{ currentItem.HasArticle ? "已有文章" : "未写文章" }}</dd>
              <dt>字幕</dt>
              <dd><span class="dot" :class="currentItem.HasSubtitle ? 'success' : 'warning'"></span>{{ currentItem.HasSubtitle ? "已有字幕" : "缺少字幕" }}</dd>
              <dt>来源</dt>
              <dd>{{ currentItem.Platform }}</dd>
              <dt>添加时间</dt>
              <dd>{{ currentItem.CreateTime }}</dd>
            </dl>
          </template>
        </aside>
      </div>
    </main>
    <ImportModal v-model:show="model.showImport" @imported="videoImported" />
    <context-menu v-model:show="menu.show" :options="menu.options">
      <context-menu-item label="编辑文章" @click="jumpDetail(menu.item)" />
      <context-menu-item label="删除" @click="deleteClick(menu.item)" />
    </context-menu>
  </div>
</template>
<script setup lang="ts">
import { NInput, NButton, NEmpty, useDialog, useMessage } from "naive-ui";
import { ContextMenu, ContextMenuItem } from "@imengyu/vue3-context-menu";
import "@imengyu/vue3-context-menu/lib/vue3-context-menu.css";
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, reactive, ref, shallowRef, watch } from "vue";
import Player from "xgplayer";
import 'xgplayer/dist/index.min.css';
import { CirclePlay, FileText, Film, HardDrive, Library, PanelRight, PenLine, Plus, Search, Trash2 } from "lucide-vue-next";
import { useStorage } from "@vueuse/core";
import { all } from "@/sqlite3.ts";
import { ipcRenderer } from "electron";
import { useRouter } from "vue-router";
import { useIpcOn } from "@/utils/ipc";
import { isDark } from "@/utils/theme";
import SettingButton from "./components/setting-button.vue";
import ThemeButton from "./components/theme-button.vue";
import ImportModal from "./components/import-modal.vue";

const router = useRouter();
const dialog = useDialog();
const message = useMessage();
const videoPlayer = shallowRef<Player>();
const listRef = ref<HTMLElement>();
const scrollTop = ref(0);
// 加载失败的封面，显示默认图标
const brokenCovers = reactive(new Set<string>());

const model = reactive<any>({
  showImport: false,
  loaded: false,
  list: [],
  keyword: "",
  // 侧边栏选中的分类：all、done、todo，或者来源的名称
  filter: "all",
  selectedId: "",
  // none：未选择，loading：正在查找视频，ready：可以播放，missing：没有视频文件
  playerState: "none",
});

// 是否显示右侧的视频信息，记住上一次的选择
const showInspector = useStorage("show-inspector", true);

const currentItem = computed(() => model.list.find((item: any) => item.Id === model.selectedId));

// 侧边栏的分类
const navGroups = computed(() => {
  const doneCount = model.list.filter((item: any) => item.HasArticle).length;
  const sources = new Map<string, number>();
  model.list.forEach((item: any) => sources.set(item.Platform, (sources.get(item.Platform) ?? 0) + 1));
  const groups = [
    {
      title: "资料库",
      items: [
        { key: "all", label: "全部视频", icon: Library, count: model.list.length },
        { key: "done", label: "已有文章", icon: FileText, count: doneCount },
        { key: "todo", label: "未写文章", icon: PenLine, count: model.list.length - doneCount },
      ],
    },
  ];
  if (sources.size) {
    groups.push({
      title: "来源",
      items: [...sources]
        .sort((a, b) => b[1] - a[1])
        .map(([name, count]) => ({ key: name, label: name, icon: name === LOCAL ? HardDrive : CirclePlay, count })),
    });
  }
  return groups;
});
const currentNav = computed(() => {
  const items = navGroups.value.flatMap((group) => group.items);
  return items.find((item) => item.key === model.filter) ?? items[0];
});

const filteredList = computed(() => {
  const keyword = model.keyword.trim().toLowerCase();
  return model.list.filter((item: any) => {
    const matched =
      model.filter === "all" ||
      (model.filter === "done" && item.HasArticle) ||
      (model.filter === "todo" && !item.HasArticle) ||
      model.filter === item.Platform;
    return matched && (item.Title ?? "").toLowerCase().includes(keyword);
  });
});

const getStatus = (item: any) => {
  if (item.HasArticle) {
    return { type: "success", text: "已有文章" };
  }
  return item.HasSubtitle ? { type: "", text: "未写文章" } : { type: "warning", text: "缺少字幕" };
};

const toggleInspector = () => {
  showInspector.value = !showInspector.value;
  if (!showInspector.value) {
    videoPlayer.value?.pause();
  }
};

// 搜索条件变化后，从头开始显示
watch(
  () => [model.keyword, model.filter],
  () => listRef.value?.scrollTo(0, 0)
);
const playerText = computed(() => {
  if (model.playerState === "missing") {
    return "没有找到本地视频文件，仍然可以编辑文章";
  }
  return model.playerState === "loading" ? "" : "选择一个视频进行播放";
});

// 首次进入和从详情返回时都会触发
onActivated(async () => {
  await getAll();
  listRef.value!.scrollTop = scrollTop.value;
});

onDeactivated(() => {
  videoPlayer.value?.pause();
});

onBeforeUnmount(() => {
  videoPlayer.value?.destroy();
});

const jumpDetail = (item: any) => {
  router.push({
    path: "/home",
    query: {
      id: item.Id,
    },
  })
};

// 视频的右键菜单
const menu = reactive<any>({
  show: false,
  item: undefined,
  options: { zIndex: 3, minWidth: 140, x: 0, y: 0, theme: "mac" },
});

const showItemMenu = (event: MouseEvent, item: any) => {
  menu.item = item;
  menu.options.theme = isDark.value ? "mac dark" : "mac";
  menu.options.x = event.x;
  menu.options.y = event.y;
  menu.show = true;
};

const deleteClick = (item: any) => {
  dialog.warning({
    title: "删除这个视频？",
    content: `“${item.Title}”的字幕和文章会一起删除，无法恢复。应用里的视频副本和截图会移到废纸篓，您导入时的原视频不受影响。`,
    positiveText: "删除",
    negativeText: "取消",
    positiveButtonProps: { type: "error" },
    onPositiveClick: () => deleteVideo(item),
  });
};

const deleteVideo = async (item: any) => {
  const selected = item.Id === model.selectedId;
  if (selected) {
    // 先停止播放，避免视频文件被占用
    destroyPlayer();
    Object.assign(model, { selectedId: "", playerState: "none" });
  }
  const result = await ipcRenderer.invoke("delete-video", item.Id);
  if (result.error) {
    message.error(result.error);
    if (selected) {
      selectItemClick(item);
    }
    return;
  }
  model.list = model.list.filter((element: any) => element.Id !== item.Id);
  // 该来源的最后一个视频被删除后，侧边栏中不再有这个分类
  if (currentNav.value.key !== model.filter) {
    model.filter = "all";
  }
  message.success("已删除");
};

const videoImported = async (id: string) => {
  await getAll();
  const item = model.list.find((element: any) => element.Id === id);
  if (item) {
    // 清空筛选条件，保证导入的视频可以看到
    Object.assign(model, { keyword: "", filter: "all" });
    selectItemClick(item);
    await nextTick();
    listRef.value?.querySelector(".item-select")?.scrollIntoView({ block: "nearest" });
  }
};

const selectItemClick = (item: any) => {
  // 双击或重复点击时，不重新加载视频
  if (item.Id === model.selectedId && model.playerState !== "missing") {
    return;
  }
  model.selectedId = item.Id;
  model.playerState = "loading";
  destroyPlayer();
  ipcRenderer.send("call-videoPath", item.FolderDate);
};

const destroyPlayer = () => {
  videoPlayer.value?.destroy();
  videoPlayer.value = undefined;
};

const LOCAL = "本地视频";
const getPlatform = (path: string) => {
  // 之前通过链接下载的记录保存的是url，导入的记录保存的是本地路径
  if (!/^https?:/i.test(path)) {
    return LOCAL;
  }
  if (path.includes("bilibili")) {
    return "哔哩哔哩";
  } else if (path.includes("youtube") || path.includes("youtu.be")) {
    return "YouTube";
  } else if (path.includes("twitter") || path.includes("//x.com")) {
    return "推特";
  } else if (path.includes("toutiao")) {
    return "今日头条";
  } else if (path.includes("douyin")) {
    return "抖音";
  } else if (path.includes("xiaohongshu")) {
    return "小红书";
  }
  return "其他";
}

const getAll = async () => {
  const rows: any = await all(
    // 字幕和文章内容较大，列表中只需要知道是否存在
    `select Id, Title, Path, CreateTime, FolderDate, CoverImage,
      coalesce(TargetSubtitles, '') <> '' as HasArticle,
      coalesce(SourceSubtitles, '') <> '' and SourceSubtitles not like '此视频无字幕文件%' as HasSubtitle
    From ParsingVideo where Env = ? order by CreateTime desc`,
    [import.meta.env.MODE]
  );
  model.list = rows.map((item: any) => ({ ...item, Platform: getPlatform(item.Path) }));
  model.loaded = true;
};

useIpcOn("reply-videoPath", (_event, folderDate: string, url: string) => {
  // 快速切换时忽略之前选中视频的返回
  if (folderDate !== currentItem.value?.FolderDate) {
    return;
  }
  destroyPlayer();
  model.playerState = url ? "ready" : "missing";
  if (url) {
    videoPlayer.value = new Player({
      id: "videoPlayer",
      url,
      height: "100%",
      width: "100%",
    });
  }
});

</script>
<style scoped>
.page {
  display: flex;
  height: 100vh;
}

.sidebar {
  width: 212px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  background: var(--sidebar-bg);
  border-right: 1px solid var(--separator);
  box-sizing: border-box;
}

.nav {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 0 10px 10px;
}

.nav-title {
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-tertiary);
}

.nav-item + .nav-title {
  margin-top: 16px;
}

.nav-item {
  width: 100%;
  height: 30px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 8px;
  border: none;
  border-radius: 6px;
  font: inherit;
  color: var(--text);
  background: transparent;
  cursor: default;
}

.nav-item:hover {
  background: var(--hover-bg);
}

.nav-item.active {
  background: var(--selected-bg);
}

.nav-item:focus-visible {
  outline: 2px solid var(--accent);
}

.nav-icon {
  flex-shrink: 0;
  color: var(--accent);
}

.nav-label {
  flex: 1;
  text-align: left;
}

.nav-count {
  font-size: 12px;
  color: var(--text-tertiary);
  font-variant-numeric: tabular-nums;
}

.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.heading {
  font-size: 15px;
  font-weight: 600;
  -webkit-app-region: drag;
}

.search {
  width: 220px;
  margin-right: 4px;
}

.body {
  flex: 1;
  min-height: 0;
  display: flex;
  border-top: 1px solid var(--separator);
}

.list {
  flex: 1;
  min-width: 0;
  overflow: auto;
  padding: 12px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(204px, 1fr));
  align-content: start;
  gap: 8px;
}

.list-empty {
  grid-column: 1 / -1;
  margin-top: 120px;
}

.item {
  min-width: 0;
  padding: 8px;
  border-radius: 12px;
  cursor: default;
  user-select: none;
}

.item:hover {
  background: var(--hover-bg);
}

.item-select,
.item-select:hover {
  background: var(--accent-soft);
}

.cover {
  position: relative;
  aspect-ratio: 16 / 9;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 8px;
  color: var(--text-tertiary);
  background: var(--cover-bg);
}

.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

/* 指向视频时才显示，避免每个视频都重复一个按钮 */
.cover-actions {
  position: absolute;
  right: 8px;
  bottom: 8px;
  display: flex;
  gap: 6px;
  opacity: 0;
  transition: opacity 0.15s;
}

.item:hover .cover-actions,
.cover-actions:focus-within {
  opacity: 1;
}

.cover-actions button {
  height: 24px;
  display: flex;
  align-items: center;
  padding: 0 10px;
  border: none;
  border-radius: 12px;
  font: inherit;
  font-size: 12px;
  color: #fff;
  background: rgba(0, 0, 0, 0.72);
}

.cover-actions .delete {
  padding: 0 5px;
}

.cover-actions .edit:hover {
  background: var(--accent);
}

.cover-actions .delete:hover {
  background: var(--red);
}

.item-title {
  height: 38px;
  margin-top: 8px;
  line-height: 19px;
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  word-break: break-word;
}

.item-info {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-top: 4px;
  font-size: 11px;
  white-space: nowrap;
  color: var(--text-secondary);
}

.item-status {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
}

.inspector {
  width: 340px;
  flex-shrink: 0;
  box-sizing: border-box;
  overflow: auto;
  padding: 16px;
  border-left: 1px solid var(--separator);
}

.player {
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: 10px;
  background: var(--player-bg);
}

#videoPlayer {
  height: 100%;
}

.player-empty {
  height: 100%;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 24px;
  text-align: center;
  color: var(--text-secondary);
}

.inspector-title {
  margin: 14px 0;
  font-size: 15px;
  font-weight: 600;
  word-break: break-word;
}

.info {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px 16px;
  margin: 18px 0 0;
}

.info dt {
  color: var(--text-secondary);
}

.info dd {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  margin: 0;
}
</style>
