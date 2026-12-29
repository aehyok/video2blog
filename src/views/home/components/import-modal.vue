<template>
  <n-modal
    :show="show"
    preset="card"
    title="导入本地视频"
    style="width: 480px"
    :closable="!importing"
    :mask-closable="!importing"
    :close-on-esc="!importing"
    @update:show="emit('update:show', $event)"
  >
    <n-form :model="model" label-placement="left" label-width="72" :show-feedback="false" class="form">
      <n-form-item label="视频文件">
        <n-input v-model:value="model.videoPath" readonly class="input" placeholder="mp4、webm、mov、mkv" />
        <n-button @click="selectVideoClick">选择</n-button>
      </n-form-item>
      <n-form-item label="字幕文件">
        <n-input v-model:value="model.subtitlePath" readonly clearable class="input" placeholder="可选，自动匹配同名字幕" />
        <n-button @click="selectSubtitleClick">选择</n-button>
      </n-form-item>
      <n-form-item label="标题">
        <n-input v-model:value="model.title" placeholder="默认使用视频文件名" />
      </n-form-item>
    </n-form>
    <template #action>
      <div class="actions">
        <n-button :disabled="importing" @click="emit('update:show', false)">取消</n-button>
        <n-button type="primary" :disabled="!model.videoPath" :loading="importing" @click="importClick">导入</n-button>
      </div>
    </template>
  </n-modal>
</template>
<script setup lang="ts">
import { reactive, ref } from "vue";
import { ipcRenderer } from "electron";
import { NButton, NForm, NFormItem, NInput, NModal, useMessage } from "naive-ui";

defineProps({ show: Boolean });
const emit = defineEmits(["update:show", "imported"]);
const message = useMessage();
const importing = ref(false);
const model = reactive({ videoPath: "", subtitlePath: "", title: "" });

const selectVideoClick = async () => {
  const result = await ipcRenderer.invoke("select-video");
  if (result) {
    Object.assign(model, result);
  }
};

const selectSubtitleClick = async () => {
  const subtitlePath = await ipcRenderer.invoke("select-subtitle");
  if (subtitlePath) {
    model.subtitlePath = subtitlePath;
  }
};

const importClick = async () => {
  importing.value = true;
  try {
    const result = await ipcRenderer.invoke("import-video", model.videoPath, model.subtitlePath, model.title);
    if (result.error) {
      message.error(result.error);
      return;
    }
    emit("imported", result.id);
    emit("update:show", false);
    message.success(result.existed ? "该视频已经导入过，已为您选中" : "导入成功");
    Object.assign(model, { videoPath: "", subtitlePath: "", title: "" });
  } finally {
    importing.value = false;
  }
};
</script>
<style scoped>
.form {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.input {
  margin-right: 8px;
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
