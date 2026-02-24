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
  background-color: #f1f5f9;
  background-image:
      linear-gradient(#c8d5e4 1px, transparent 1px),
      linear-gradient(90deg, #c8d5e4 1px, transparent 1px);
  background-size: 20px 20px;
  color: #0f172a;
}
* {
  box-sizing: border-box;
}
</style>
