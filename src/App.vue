<script setup lang="ts">
import CanvasRenderer from './components/CanvasRenderer.vue'
import Toolbar from './components/Toolbar.vue'
import PropertiesPanel from './components/PropertiesPanel.vue'
import ContextMenu from './components/ContextMenu.vue'
import StatusTooltip from './components/StatusTooltip.vue'
</script>

<template>
  <Toolbar />
  <PropertiesPanel />
  <ContextMenu />
  <StatusTooltip />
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
