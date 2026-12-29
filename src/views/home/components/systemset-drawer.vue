<template>
  <n-modal
    :show="showActive"
    preset="card"
    :title="showForm ? (dynamicForm.id ? '编辑模型' : '新增模型') : '设置'"
    style="width: 560px"
    @update:show="closeClick"
  >
    <template v-if="!showForm">
      <div class="appearance">
        <span>外观</span>
        <n-radio-group :value="themeMode" size="small" @update:value="setThemeMode">
          <n-radio-button value="system">跟随系统</n-radio-button>
          <n-radio-button value="light">白天</n-radio-button>
          <n-radio-button value="dark">黑夜</n-radio-button>
        </n-radio-group>
      </div>
      <div class="section-header">
        <span>AI模型</span>
        <n-button size="tiny" secondary @click="addOpenApiClick">新增</n-button>
      </div>
      <div class="group">
        <div v-for="item in state.openApiList" :key="item.Id" class="row">
          <span class="dot" :class="{ success: item.IsDefault == 1 }"></span>
          <div class="row-main">
            <div>{{ item.Model }}</div>
            <div class="row-sub">{{ item.BaseUrl }}</div>
          </div>
          <span class="row-status">{{ item.IsDefault == 1 ? "使用中" : "未启用" }}</span>
          <n-button size="tiny" secondary @click="changeStatus(item)">{{ item.IsDefault == 1 ? "禁用" : "启用" }}</n-button>
          <n-button size="tiny" quaternary @click="editOpenApiClick(item)">编辑</n-button>
        </div>
        <div v-if="!state.openApiList.length" class="row row-sub">还没有添加模型</div>
      </div>
      <p class="note">
        生成文章使用本机的Codex，这里的模型只用于“AI改写”中的API Key方式。支持One-Api平台：https://github.com/songquanpeng/one-api
      </p>
      <p class="note">Powered by aehyok v{{ packageInfo.version }} Copyright © 2024 - All right reserved.</p>
    </template>
    <n-form v-else ref="formRef" label-placement="top" :model="dynamicForm">
      <n-form-item
          label="模型"
          path="model"
          :rule="{
              required: true,
              message: '请输入模型名称',
              trigger: ['input', 'blur'],
            }"
      >
        <n-input v-model:value="dynamicForm.model" placeholder="例如 gpt-4o" clearable />
      </n-form-item>
      <n-form-item
          label="接口地址"
          path="baseUrl"
          :rule="{
              required: true,
              message: '请输入接口地址',
              trigger: ['input', 'blur'],
            }"
      >
        <n-input v-model:value="dynamicForm.baseUrl" placeholder="例如 https://api.example.com/v1" clearable />
      </n-form-item>
      <n-form-item
          label="API Key"
          path="apiKey"
          :rule="{
              required: true,
              message: '请输入API Key',
              trigger: ['input', 'blur'],
            }"
      >
        <n-input v-model:value="dynamicForm.apiKey" type="password" show-password-on="click" placeholder="请输入API Key" clearable />
      </n-form-item>
      <n-form-item
          label="备注"
          path="remark"
          :rule="{
              required: false,
              message: '请输入备注',
              trigger: ['input', 'blur'],
            }"
      >
        <n-input v-model:value="dynamicForm.remark" placeholder="可选" clearable />
      </n-form-item>
    </n-form>
    <template v-if="showForm" #action>
      <div class="actions">
        <n-button @click="showForm = false">取消</n-button>
        <n-button type="primary" @click="saveOpenApiClick">保存</n-button>
      </div>
    </template>
  </n-modal>
</template>
<script lang="ts" setup>
import { onMounted, reactive, ref, toRaw, watchEffect } from 'vue';
import { all, run } from "@/sqlite3.ts";
import { 
  useMessage,
  NModal,
  NForm,
  NFormItem,
  NInput,
  NButton,
  NRadioButton,
  NRadioGroup
} from "naive-ui";
import { setThemeMode, themeMode } from "@/utils/theme";
import packageInfo from "../../../../package.json";

const emit = defineEmits(["update:showActive"])
const props = defineProps({
  showActive: Boolean,
})

onMounted(() => {
  console.log("systemset.vue onMouted加载成功","error")
})

const closeClick = ()=> {
  emit("update:showActive", false)
}
const message = useMessage();
const showForm = ref(false)
const formRef = ref();

const state = reactive<any>({
  openApiList: []
});

const dynamicForm = reactive({
  id: "",
  model: "",
  baseUrl: "",
  apiKey: "",
  remark: "",
  isDefault: 0,
});

const getOpenApiList = async() =>  {
  const rows = await all(
      "select * from OpenAPI",
      []
  );
  state.openApiList = rows;
}

/**
 * 修改状态，同时只有一个启用，启用时自动禁用之前的
 */
const changeStatus = async(item: any) => {
  const enable = item.IsDefault !== 1;
  await run(`UPDATE OpenAPI SET IsDefault = CASE WHEN Id = $1 THEN $2 ELSE 0 END`, [item.Id, enable ? 1 : 0]);
  message.success(enable ? `已切换为 ${item.Model}` : "已禁用");
  await getOpenApiList();
}

/**
 * 编辑
 * @param item
 */
const editOpenApiClick = (item: any) => {
  showForm.value = true;
  dynamicForm.id = item.Id;
  dynamicForm.model = item.Model;
  dynamicForm.remark = item.Remark;
  dynamicForm.apiKey = item.ApiKey;
  dynamicForm.baseUrl = item.BaseUrl;
}

const saveOpenApiClick = async(e: any) => {
  e.preventDefault();

  formRef.value?.validate(async(errors: any) => {
    if (!errors) {
      // 修改
      if(dynamicForm.id) {
        const updateSql = `
          UPDATE OpenAPI
          SET Model = $1, BaseUrl = $2, ApiKey = $3, Remark = $4
          WHERE Id = $5
        `;
        const result = await run(updateSql, [dynamicForm.model, dynamicForm.baseUrl, dynamicForm.apiKey, dynamicForm.remark, dynamicForm.id]);
        if(!result) {
          message.success("修改成功")
          await getOpenApiList();
          setTimeout(() => {
            showForm.value = false;
          }, 500)
        }
      }
      // 新增
      else {
        const insertSql = `insert into OpenAPI (Model, BaseUrl, ApiKey, Remark, IsDefault)
                     values ($Model, $BaseUrl, $ApiKey, $Remark, $IsDefault)`;
        let data = toRaw(dynamicForm);
        const result =  await run(insertSql, {
          $Model: data.model,
          $BaseUrl: data.baseUrl,
          $ApiKey: data.apiKey,
          $Remark: data.remark,
          $IsDefault: 0
        } );
        if(!result) {
          message.success("新增成功")
          await getOpenApiList();
          setTimeout(() => {
            showForm.value = false;
          }, 500)
        }
      }
    }
    else {
      console.log('errors', errors)
    }
  })
}

const addOpenApiClick = () => {
  showForm.value = true;
  dynamicForm.id = "";
  dynamicForm.model = "";
  dynamicForm.remark = "";
  dynamicForm.apiKey = "";
  dynamicForm.baseUrl = "";
}

watchEffect(async() => {
  if(props.showActive) {
    showForm.value = false;
    await getOpenApiList();
    state.showMenu = true;
  }
});
</script>
<style scoped>
.appearance {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
  font-weight: 600;
}

.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  font-weight: 600;
}

.group {
  max-height: 320px;
  overflow: auto;
  border-radius: 8px;
  background: var(--group-bg);
}

.row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
}

.row + .row {
  border-top: 1px solid var(--separator);
}

.row-main {
  flex: 1;
  min-width: 0;
  margin-left: 2px;
}

.row-sub {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  color: var(--text-secondary);
}

.row-status {
  font-size: 12px;
  color: var(--text-secondary);
}

.note {
  margin: 12px 0 0;
  font-size: 12px;
  color: var(--text-secondary);
}

.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
