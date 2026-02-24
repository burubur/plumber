<script setup lang="ts">
import { usePlumberStore } from '../store/plumberStore';
import { MousePointer2, PenTool, Ruler, Square, PanelLeft, Undo, Redo, Box, Grid2x2 } from 'lucide-vue-next';

const store = usePlumberStore();

function setMode(mode: 'draw' | 'select' | 'guide') {
  store.setAppMode(mode);
}

function addStructure(type: 'floor' | 'wall') {
    window.dispatchEvent(new CustomEvent('add-structure', { detail: { type } }));
}

function undo() {
    window.dispatchEvent(new Event('plumber-undo'));
}

function redo() {
    window.dispatchEvent(new Event('plumber-redo'));
}

function toggleViewMode() {
    // Simulate W keydown so InteractionManager handles scene traversal
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true }));
}
</script>

<template>
  <div class="excalidraw-toolbar">
    <button class="tool-btn" :class="{ active: store.appMode === 'select' }" @click="setMode('select')" title="Select / View (V)">
        <MousePointer2 />
    </button>
    <button class="tool-btn" :class="{ active: store.appMode === 'draw' }" @click="setMode('draw')" title="Draw Pipe (P)">
        <PenTool />
    </button>
    <button class="tool-btn" :class="{ active: store.appMode === 'guide' }" @click="setMode('guide')" title="Add Guide (T)">
        <Ruler />
    </button>
    <div class="divider"></div>
    <button class="tool-btn" @click="addStructure('floor')" title="Add Floor">
        <Square />
    </button>
    <button class="tool-btn" @click="addStructure('wall')" title="Add Wall">
        <PanelLeft />
    </button>
    <div class="divider"></div>
    <button class="tool-btn" :disabled="!store.canUndo" @click="undo" title="Undo (Cmd+Z)">
        <Undo />
    </button>
    <button class="tool-btn" :disabled="!store.canRedo" @click="redo" title="Redo (Cmd+Y / Cmd+Shift+Z)">
        <Redo />
    </button>
    <div class="divider"></div>

    <!-- ─── View Mode Badge ──────────────────────────────────────── -->
    <button
      class="view-mode-btn"
      :class="{ wireframe: store.isWireframeMode }"
      @click="toggleViewMode"
      :title="`Toggle View Mode (W) — Currently: ${store.isWireframeMode ? 'Wireframe' : 'Object Mode'}`"
    >
      <span class="view-mode-icon">
        <Grid2x2 v-if="store.isWireframeMode" :size="15" />
        <Box v-else :size="15" />
      </span>
      <span class="view-mode-label">{{ store.isWireframeMode ? 'Wireframe' : 'Object Mode' }}</span>
    </button>
  </div>
</template>

<style scoped>
.excalidraw-toolbar {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: 4px;
    background: #ffffff;
    box-shadow:
        0 2px 4px rgba(0, 0, 0, 0.1),
        0 0 0 1px rgba(0, 0, 0, 0.05);
    border-radius: 8px;
    padding: 6px;
    position: absolute;
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 10;
}

.tool-btn {
    background: transparent;
    border: none;
    color: #4b5563;
    width: 36px;
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    cursor: pointer;
    transition: background 0.15s, color 0.15s;
}

.tool-btn:hover:not(:disabled) {
    background: #f3f4f6;
    color: #1f2937;
}

.tool-btn.active {
    background: #e0e7ff;
    color: #4f46e5;
}

.tool-btn:active:not(:disabled) {
    transform: scale(0.95);
}

.divider {
    width: 1px;
    height: 24px;
    background-color: #e5e7eb;
    margin: 0 4px;
}

/* ─── View Mode Badge ──────────────────────────────────────── */
.view-mode-btn {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 0 10px;
    height: 30px;
    border-radius: 6px;
    border: 1.5px solid #d1d5db;
    background: #f9fafb;
    color: #374151;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.01em;
    cursor: pointer;
    transition: background 0.15s, color 0.15s, border-color 0.15s, box-shadow 0.15s;
    white-space: nowrap;
}

.view-mode-btn:hover {
    background: #f3f4f6;
    border-color: #9ca3af;
    color: #111827;
}

.view-mode-btn.wireframe {
    background: #1e1e2e;
    border-color: #6366f1;
    color: #a5b4fc;
    box-shadow: 0 0 0 2px rgba(99, 102, 241, 0.2);
}

.view-mode-btn.wireframe:hover {
    background: #2d2d44;
    border-color: #818cf8;
    color: #c7d2fe;
}

.view-mode-icon {
    display: flex;
    align-items: center;
}
</style>
