<script setup lang="ts">
import CanvasRenderer from './components/CanvasRenderer.vue'
import Toolbar from './components/Toolbar.vue'
</script>

<template>
  <Toolbar />
  <CanvasRenderer />
</template>

<style>
/* Global resets */
body, html {
  margin: 0;
  padding: 0;
  overflow: hidden;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  background-color: #f1f5f9; /* Slate 100 bg */
  color: #0f172a;
}
* {
  box-sizing: border-box;
}
</style>
