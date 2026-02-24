<script setup lang="ts">
import { usePlumberStore } from '../store/plumberStore';

const store = usePlumberStore();
</script>

<template>
    <div v-show="store.tooltipVisible && !store.contextMenuActive" 
         id="tooltip"
         :style="{ left: store.tooltipPosition.x + 'px', top: store.tooltipPosition.y + 'px' }">
        {{ store.tooltipText }}
    </div>
</template>

<style scoped>
#tooltip {
    position: absolute;
    background: rgba(15, 23, 42, 0.85);
    color: #f8fafc;
    padding: 8px 12px;
    border-radius: 6px;
    font-size: 0.8rem;
    pointer-events: none;
    z-index: 1000;
    box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
    backdrop-filter: blur(4px);
    white-space: pre-line;
    line-height: 1.4;
}
</style>
