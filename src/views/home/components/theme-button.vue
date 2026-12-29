<template>
  <button class="icon-button" :title="title" :aria-label="title" @click="setThemeMode(isDark ? 'light' : 'dark')">
    <component :is="isDark ? Sun : Moon" :size="17" />
  </button>
</template>
<script setup lang="ts">
import { computed } from "vue";
import { Moon, Sun } from "lucide-vue-next";
import { isDark, setThemeMode } from "@/utils/theme";

const title = computed(() => (isDark.value ? "切换到白天" : "切换到黑夜"));
</script>
