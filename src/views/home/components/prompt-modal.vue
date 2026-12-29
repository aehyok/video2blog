<template>
  <n-modal
    style="width: 640px;"
    :show = "showPromptModal" 
    preset="dialog"
    :show-icon="false"
    :closable="!generating"
    :close-on-esc="!generating"
    @close="closeClick"
    @esc="closeClick"
    title="生成文章"
    :mask-closable="false"
  >
    <n-spin :show="generating">
      <template #description>
        <div>Codex正在生成文章，已用时 {{ seconds }} 秒，字幕较长时需要几分钟</div>
      </template>
      <div class="field-label">提示词</div>
      <n-input v-model:value="formPrompt" type="textarea" rows="20" :resizable="false"/>
    </n-spin>
    <div class="status">
      <span class="dot" :class="codexStatus.ready ? 'success' : 'warning'"></span>Codex状态：{{ codexStatus.text }}
    </div>
    <template #action>
      <div style="display: flex; justify-content: space-between; width: 100%;">
        <n-button quaternary :disabled="generating" @click="savePromptClick">保存提示词</n-button>
        <div style="display: flex; gap: 8px;">
          <n-button v-if="generating" type="error" @click="cancelCodex">停止</n-button>
          <n-button v-else @click="closeClick">关闭</n-button>
          <n-button type="primary" :disabled="generating || !codexStatus.ready" @click="generateClick">生成文章</n-button>
        </div>
      </div>
    </template>
  </n-modal>
</template>
<script setup lang="ts">
  import { get, run } from "@/sqlite3.ts";
  import { useCodex, useSeconds } from "@/utils/codex";
  import { useDialog, useMessage, NButton, NInput, NModal, NSpin } from 'naive-ui';
  import { ref, watch } from 'vue';

  const message = useMessage()
  const dialog = useDialog()

  const props = defineProps({
    showPromptModal: Boolean,
    // 原始字幕
    subtitles: { type: String, default: "" },
    // 右侧是否已经有文章
    hasArticle: Boolean
  })

  const emit = defineEmits(["update:showPromptModal", "generated"]);

  const formPrompt = ref<string>("")
  const { codexStatus, generating, checkCodex, generateByCodex, cancelCodex } = useCodex()
  const { seconds, startSeconds, stopSeconds } = useSeconds()

  const savePromptClick = async() => {
    const updateSql = `
        UPDATE PromptList
        SET Prompt = $1
        WHERE Code = $2
      `;
    await run(updateSql, [formPrompt.value, "srt2blog"]);
    message.success("保存成功")
  }

  const closeClick = () => {
    if(!generating.value) {
      emit("update:showPromptModal", false)
    }
  }

  const generateClick = () => {
    if(!props.subtitles.trim()) {
      message.warning("没有字幕内容，请先在左侧填入字幕")
      return
    }
    if(!props.hasArticle) {
      generate()
      return
    }
    dialog.warning({
      title: "覆盖已有文章",
      content: "右侧已经有文章内容，生成后将会被替换，是否继续？",
      positiveText: "继续",
      negativeText: "取消",
      onPositiveClick: () => {
        generate()
      },
    })
  }

  const generate = async() => {
    startSeconds()
    try {
      const text = await generateByCodex("article", formPrompt.value, props.subtitles)
      if(text === null) {
        message.info("已停止生成")
        return
      }
      emit("generated", text)
      emit("update:showPromptModal", false)
    } catch (error: any) {
      message.error(`生成文章失败：${error?.message ?? error}`, { duration: 8000, closable: true })
    } finally {
      stopSeconds()
    }
  }

  watch(() => props.showPromptModal, async(show) => {
    if(!show) {
      return
    }
    const promptInfo: any = await get(`select Prompt from PromptList where Code = ?`, "srt2blog")
    formPrompt.value = promptInfo?.Prompt ?? ""
    await checkCodex()
  }, { immediate: true })
</script>
<style scoped>
.field-label {
  margin-bottom: 6px;
  color: var(--text-secondary);
}

.status {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  color: var(--text-secondary);
}
</style>
