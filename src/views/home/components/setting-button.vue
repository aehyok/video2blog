<template>
  <button class="icon-button" title="设置" aria-label="设置" @click="showActive = true"><Settings :size="17" /></button>
  <SystemSettingDrawer v-model:showActive="showActive" />
</template>
<script setup lang="ts">
import { ref, defineAsyncComponent } from "vue";
import { Settings } from "lucide-vue-next";

const SystemSettingDrawer = defineAsyncComponent(() => import("./systemset-drawer.vue"));

const showActive = ref(false);
</script>
