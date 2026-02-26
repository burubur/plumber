<script setup lang="ts">
import CanvasRenderer from './components/CanvasRenderer.vue'
import Toolbar from './components/Toolbar.vue'
import PropertiesPanel from './components/PropertiesPanel.vue'
import ContextMenu from './components/ContextMenu.vue'
import StatusTooltip from './components/StatusTooltip.vue'
import FittingsSidebar from './components/FittingsSidebar.vue'
</script>

<template>
  <Toolbar />
  <FittingsSidebar />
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
  background-color: #eef2f7;
  background-image:
      /* Fine subgrid — 20 px cells */
      linear-gradient(rgba(180, 200, 220, 0.45) 1px, transparent 1px),
      linear-gradient(90deg, rgba(180, 200, 220, 0.45) 1px, transparent 1px),
      /* Major grid — 100 px cells (every 5th minor line) */
      linear-gradient(rgba(140, 170, 200, 0.75) 1px, transparent 1px),
      linear-gradient(90deg, rgba(140, 170, 200, 0.75) 1px, transparent 1px);
  background-size:
      20px 20px,
      20px 20px,
      100px 100px,
      100px 100px;
  color: #0f172a;
}
* {
  box-sizing: border-box;
}
</style>
