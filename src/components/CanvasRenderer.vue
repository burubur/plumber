<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue';
import { PlumberEngine } from '../engine/PlumberEngine';

const canvasRef = ref<HTMLCanvasElement | null>(null);

let engine: PlumberEngine | null = null;

onMounted(() => {
  if (canvasRef.value) {
    // Canvas must be in DOM first before ThreeJS attaches to it
    engine = new PlumberEngine(canvasRef.value);
  }
});

onBeforeUnmount(() => {
  if (engine) engine.dispose();
});
</script>

<template>
  <div class="canvas-container" ref="canvasContainer">
    <canvas ref="canvasRef"></canvas>
  </div>
</template>

<style scoped>
.canvas-container {
  width: 100vw;
  height: 100vh; /* Fill the whole window like the monolith did */
  position: absolute;
  top: 0;
  left: 0;
  overflow: hidden;
  z-index: 0;
}

canvas {
  display: block;
  outline: none;
}
</style>
