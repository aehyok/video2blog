<template>
    <n-modal
      style="width: 960px;"
      :show = "showAIModal" 
      preset="dialog"
      :show-icon="false"
      :closable="!rewriting"
      :close-on-esc="!rewriting"
      @close="closeClick"
      @esc="closeClick"
      title="AI改写"
      :mask-closable="false"
    >
      <div class="engine">
        <n-radio-group v-model:value="engine" size="small" :disabled="rewriting">
          <n-radio-button value="codex">Codex订阅</n-radio-button>
          <n-radio-button value="api">API Key</n-radio-button>
        </n-radio-group>
        <span v-if="engine === 'codex'" class="status">
          <span class="dot" :class="codexStatus.ready ? 'success' : 'warning'"></span>Codex状态：{{ codexStatus.text }}
        </span>
        <span v-else class="status">使用右上角设置中启用的AI模型</span>
      </div>
      <n-spin :show="rewriting">
        <template #description>正在重写，已用时 {{ seconds }} 秒</template>
        <div class="field-label">提示词</div>
        <n-input v-model:value="formPrompt" type="textarea" rows="5" :resizable="false"/>
        <!-- 原文和结果并排显示，方便对照 -->
        <div class="compare">
          <div>
            <div class="field-label">原文</div>
            <n-input v-model:value="selectContent" type="textarea" rows="14" :resizable="false"/>
          </div>
          <div>
            <div class="field-label">重写后</div>
            <n-input v-model:value="reWriteContent" type="textarea" rows="14" :resizable="false" placeholder="点击“重写”后在这里显示，可以手动修改"/>
          </div>
        </div>
      </n-spin>
      <template #action>
        <div class="actions">
          <n-button quaternary :disabled="rewriting" @click="savePromptCallback()">保存提示词</n-button>
          <div class="actions-right">
            <n-button :disabled="rewriting" @click="closeClick()">取消</n-button>
            <n-button v-if="rewriting" type="error" @click="stopClick()">停止</n-button>
            <!-- 有结果之后，主要操作由重写变为替换 -->
            <n-button v-else :type="hasResult ? 'default' : 'primary'" :disabled="engine === 'codex' && !codexStatus.ready" @click="rewriteClick()">重写</n-button>
            <n-button :type="hasResult ? 'primary' : 'default'" :disabled="rewriting || !hasResult" @click="replacePromptCallback()">替换选中的内容</n-button>
          </div>
        </div>
      </template>
    </n-modal>
  
</template>
<script setup lang="ts">
  import { run, get } from '../../../sqlite3';
  import { useCodex, useSeconds } from '@/utils/codex';
  import { useStorage } from '@vueuse/core';
  import { useMessage, NInput, NModal, NButton, NRadioButton, NRadioGroup, NSpin } from 'naive-ui';
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import OpenAI from 'openai';

  const props = defineProps({
    showAIModal: Boolean,
    videoKey: String,
    selectCode: String,
    selectInput: String,
    target: Object,
  })

  const emit = defineEmits(["update:showAIModal"]);
  
  const formPrompt = ref<string>("")
  const selectContent = ref<string>("")
  const reWriteContent = ref<string>("")
  const hasResult = computed(() => !!reWriteContent.value.trim())
  const rewriting = ref<boolean>(false)
  // 改写方式，记住上一次的选择
  const engine = useStorage<"codex" | "api">("rewrite-engine", "codex")
  const message = useMessage()
  const { codexStatus, checkCodex, generateByCodex, cancelCodex } = useCodex()
  const { seconds, startSeconds, stopSeconds } = useSeconds()
  let abortController: AbortController | undefined

  const savePromptCallback = async() => {
    const updateSql = `
        UPDATE PromptList
        SET Prompt = $1
        WHERE Code = $2
      `;
    await run(updateSql, [formPrompt.value, props.selectCode]);
    message.success("保存成功")
  }

  /**
   * 使用设置中启用的AI模型进行改写，one-api 统一接口
   * @returns 改写后的内容，被停止时返回null
   */
  const rewriteByApi = async(): Promise<string | null> => {
    const aiApi: any = await get(`select * from OpenAPI where IsDefault = 1`, [])
    if(!aiApi) {
      throw new Error("请先在右上角的设置中启用一个AI模型")
    }
    const client = new OpenAI({
      apiKey: aiApi.ApiKey,
      dangerouslyAllowBrowser: true,
      baseURL: aiApi.BaseUrl,
    });

    const content = `${formPrompt.value} \n
                      内容如下：\n
                      ---------------------\n
                      ${selectContent.value}  \n
    ------------------------------` 
    const controller = new AbortController()
    abortController = controller
    try {
      const chatCompletion = await client.chat.completions.create({
        messages: [{ role: 'user', content: content }],
        model: aiApi.Model,
      }, { signal: controller.signal });
      return chatCompletion.choices[0].message.content ?? "";
    } catch (error) {
      if(controller.signal.aborted) {
        return null
      }
      throw error
    } finally {
      abortController = undefined
    }
  }

  const rewriteClick = async() => {
    if(!selectContent.value.trim()) {
      message.warning("没有要重写的内容，请先在文章中选中一段文字")
      return
    }
    rewriting.value = true
    startSeconds()
    try {
      const text = engine.value === "codex"
        ? await generateByCodex("rewrite", formPrompt.value, selectContent.value)
        : await rewriteByApi()
      if(text === null) {
        message.info("已停止重写")
        return
      }
      reWriteContent.value = text
    } catch (error: any) {
      console.error("AI重写失败", error)
      message.error(`AI重写失败：${error?.message ?? error}`, { duration: 8000, closable: true })
    } finally {
      stopSeconds()
      rewriting.value = false
    }
  }

  const stopClick = () => {
    if(engine.value === "codex") {
      cancelCodex()
    } else {
      abortController?.abort()
    }
  }

  const replacePromptCallback = () => {
    emit("update:showAIModal", false);

    (props.target as any).insert(() => ({
      // 要插入的文本
      targetValue: ` ${reWriteContent.value}`,
      select: true,
      deviationStart: 0,
      deviationEnd: 0
    }))
  }

  const closeClick = () => {
    if(!rewriting.value) {
      emit("update:showAIModal", false)
    }
  }

  watch(() => props.showAIModal, async(show) => {
    if(!show) {
      return
    }
    selectContent.value = props.selectInput ?? ""
    reWriteContent.value = ""
    const promptInfo: any = await get(`select Prompt from PromptList where Code = ?`, props.selectCode)
    formPrompt.value = promptInfo?.Prompt ?? ""
  }, { immediate: true })

  // 只有使用codex时才检查登录状态
  watch(() => props.showAIModal && engine.value === "codex", (needCheck) => {
    if(needCheck) {
      checkCodex()
    }
  }, { immediate: true })

  onBeforeUnmount(() => abortController?.abort())

</script>
<style scoped>
.engine,
.status {
  display: flex;
  align-items: center;
}

.engine {
  gap: 14px;
  margin-bottom: 14px;
}

.status {
  gap: 6px;
  color: var(--text-secondary);
}

.field-label {
  margin-bottom: 6px;
  color: var(--text-secondary);
}

.compare {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
  margin-top: 14px;
}

.actions {
  display: flex;
  justify-content: space-between;
  width: 100%;
}

.actions-right {
  display: flex;
  gap: 8px;
}
</style>
