<script setup lang="ts">
import { usePlumberStore } from '../store/plumberStore';
import { MousePointer2, PenTool, Ruler, Square, PanelLeft, Undo, Redo } from 'lucide-vue-next';

const store = usePlumberStore();

// We'll dispatch an event or call store actions on these buttons later.
// For now, we wire up the mode select buttons so they highlight correctly.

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
    position: absolute; /* Floating */
    top: 20px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 10; /* Above canvas */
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
</style>
