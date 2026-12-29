<template>
  <!---区间图片选择------>
  <n-modal 
    style="width: 860px;"
    :show = "showImageModal" 
    preset="dialog" 
    :showIcon="false"
    :title="`选择图片（${everyStartTime} - ${everyEndTime}）`"
    @after-leave="closeImageModalClick"
    positive-text="确定"
    negative-text="关闭"
    @positive-click="submitClick"
    @negative-click="cancelClick"
    @close = "cancelClick"
    >
    <n-spin :show="state.showImagePin" :description="state.imageLoadingText">
      <div class="dedupe">
        <span>去除重复图片</span>
        <n-button-group size="small">
          <n-button @click="reImage(10)">默认</n-button>
          <n-button @click="reImage(20)">较强</n-button>
          <n-button @click="reImage(25)">强</n-button>
          <n-button @click="reImage(30)">最强</n-button>
        </n-button-group>
      </div>
      <n-scrollbar style="height: 460px">
        <n-checkbox-group v-model:value="state.checkImageList">
          <div class="grid">
            <div v-for="item in state.imageList" :key="item.file" class="image" :class="{ checked: state.checkImageList.includes(item.file) }">
              <n-image :src="item.url" :alt="item.file" object-fit="contain" />
              <n-checkbox :value="item.file" class="check" />
              <div class="caption"><span>{{ item.file }}</span><span>{{ item.size }}</span></div>
            </div>
          </div>
        </n-checkbox-group>
      </n-scrollbar>
    </n-spin>
    <template #action>
      <div class="actions">
        <n-button quaternary @click="compressClick()">压缩选中的图片</n-button>
        <div class="actions-right">
          <n-button @click="cancelClick()">取消</n-button>
          <n-button type="primary" @click="submitClick()">插入到文章</n-button>
        </div>
      </div>
    </template>
  </n-modal>
</template>
<script setup lang="ts">
  import { useMessage, NButton, NButtonGroup, NImage, NCheckbox, NCheckboxGroup, NSpin, NModal, NScrollbar } from "naive-ui"
  import { reactive, toRaw, watchEffect } from 'vue';
  import { upload } from '@/utils/request';
  import { ipcRenderer } from 'electron'
  import { useIpcOn } from '@/utils/ipc';

  const props = defineProps({
    showImageModal: Boolean,
    target: Object,
    videoData: Object,
    everyStartTime: String,
    everyEndTime: String
  })

  const emit = defineEmits(["update:showImageModal", "resetToken"]);
  const message = useMessage();

  const state = reactive<any>({
    imageList: [],
    checkImageList: [],
    showImagePin: false,
    imageLoadingText: "",
  })
  const submitClick = async() => {
    state.showImagePin = true;
    state.imageLoadingText = "正在上传图片...";
    try {
      // 逐个上传，保证插入的顺序和图片的顺序一致
      const images = state.imageList.filter((item: any) => state.checkImageList.includes(item.file));
      for (const image of images) {
        const base64 = await ipcRenderer.invoke("read-image", image.path);
        const response: any = await upload(`data:image/png;base64,${base64}`);
        if(response?.status != 200 || response.data.code != 0) {
          if(response?.data?.code == 70004) {
            message.error("mdnice.com:"+response.data.message+",即将重新扫码登录")
            emit("resetToken");
          }
          else {
            message.error(`图片${image.file}上传失败，可能文件过大，请压缩后重试或选择其他图片`)
          }
          return;
        }
        (props.target as any).insert((selectedContent: any) => {
          const imagenode =  `![](${response.data.data})`;
          return {
            // 要插入的文本
            targetValue: `${selectedContent}\n ${imagenode}`,
            select: true,
            deviationStart: 0,
            deviationEnd: 0
          };
        })
        // 已经插入的取消勾选，失败后重试时不会重复插入
        state.checkImageList = state.checkImageList.filter((file: string) => file !== image.file);
      }
      emit("update:showImageModal", false)
    } catch (error: any) {
      console.error("上传图片失败", error);
      message.error(`上传图片失败：${error?.message ?? error}`);
    } finally {
      state.showImagePin = false;
    }
  }

  const cancelClick = () => {
    console.log("cancelCallback")
    // state.showImageModal = false
    emit("update:showImageModal", false)
  }

  const closeImageModalClick = () => {
    console.log('closeImageModalClick')
    // state.showImageModal = false
    emit("update:showImageModal", false)
  }

  const compressClick = () => {
    if(state.checkImageList.length === 0) {
      message.warning("请选择要压缩的图片")
      return
    }
    let current = props.videoData as any;
    state.showImagePin = true;
    state.imageLoadingText = "正在压缩图片，并去除压缩前的图片...";
    ipcRenderer.send('call-image-compress', current.FolderDate, props.everyStartTime, toRaw(state.checkImageList));
  }

  watchEffect(() => {
    if(!props.showImageModal) {
      return
    }
    refreshImageList();
  })

  const refreshImageList = () => {
    state.imageList = []
    state.checkImageList = []
    state.showImagePin = true;
    state.imageLoadingText = "正在获取图片，并去除重复图片...";
    const current: any = props.videoData;
    ipcRenderer.send('call-image-ffmpeg', current.FolderDate, props.everyStartTime, props.everyEndTime, 0);
  }

  useIpcOn("reply-image-compress", () => {
    message.success("图片压缩成功")
    refreshImageList();
  })

  useIpcOn("reply-image-list", (_event, folderDate: string, startTime: string, images: any[]) => {
    // 忽略之前时间区间的返回
    if(folderDate !== props.videoData?.FolderDate || startTime !== props.everyStartTime) {
      return
    }
    state.imageList = images.map((item) => ({
      ...item,
      size: `${(item.size/1024/1024).toFixed(2)}MB`,
    }));
    state.showImagePin = false;
  })

  // 错误信息由父组件统一提示
  useIpcOn("reply-error", () => {
    state.showImagePin = false;
  })

  const reImage = (muptiple: number) => {
    state.imageList = []
    state.showImagePin = true;
    state.imageLoadingText = "正在加倍去除重复图片...";
    const current: any = props.videoData;
    ipcRenderer.send('call-image-ffmpeg', current.FolderDate, props.everyStartTime, props.everyEndTime, muptiple);
  }

</script>
<style scoped>
.dedupe {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  margin-bottom: 12px;
  color: var(--text-secondary);
}

.grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  padding: 3px 12px 3px 3px;
}

.image {
  position: relative;
  min-width: 0;
}

.image :deep(.n-image) {
  display: flex;
  aspect-ratio: 16 / 9;
  overflow: hidden;
  border-radius: 8px;
  background: var(--player-bg);
}

.image :deep(.n-image img) {
  width: 100%;
  height: 100%;
}

.checked :deep(.n-image) {
  box-shadow: 0 0 0 3px var(--accent);
}

.check {
  position: absolute;
  top: 8px;
  right: 8px;
}

.check :deep(.n-checkbox-box) {
  background-color: rgba(0, 0, 0, 0.5);
}

.check.n-checkbox--checked :deep(.n-checkbox-box) {
  background-color: var(--accent);
}

.check :deep(.n-checkbox-box__border) {
  border: 1.5px solid #fff;
}

.caption {
  display: flex;
  justify-content: space-between;
  margin-top: 4px;
  font-size: 11px;
  color: var(--text-secondary);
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
