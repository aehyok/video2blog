<template>
  <n-config-provider :theme="isDark ? darkTheme : null" :theme-overrides="getThemeOverrides(isDark)">
    <!-- 提示显示在工具栏下方，避免遮挡工具栏 -->
    <n-message-provider :container-style="{ top: '64px' }">
      <n-dialog-provider>
        <n-modal-provider>
          <!-- 缓存首页，从详情返回时保留搜索条件和滚动位置 -->
          <router-view v-slot="{ Component }">
            <keep-alive include="main">
              <component :is="Component" />
            </keep-alive>
          </router-view>
        </n-modal-provider>
    </n-dialog-provider>
  </n-message-provider>
  </n-config-provider>
</template>
<script setup lang="ts">
import { darkTheme, NConfigProvider, NMessageProvider, NDialogProvider, NModalProvider } from 'naive-ui'
import { getThemeOverrides } from "./theme"
import { isDark } from "@/utils/theme"
</script>