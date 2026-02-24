<script setup lang="ts">
import { usePlumberStore } from '../store/plumberStore';

const store = usePlumberStore();

const colors = [
    { value: '#94a3b8', label: 'Vent / Waste (Gray)' },
    { value: '#ef4444', label: 'Hot Water (Red)' },
    { value: '#3b82f6', label: 'Cold Water (Blue)' },
    { value: '#a855f7', label: 'Reclaimed (Purple)' },
    { value: '#f59e0b', label: 'Gas (Yellow)' },
];

const sizes = [
    { value: 0.125, label: '1/4 inch' },
    { value: 0.25, label: '1/2 inch' },
    { value: 0.375, label: '3/4 inch' },
    { value: 0.5, label: '1 inch' },
    { value: 0.75, label: '1.5 inch' },
    { value: 1.0, label: '2 inch' },
    { value: 1.25, label: '2.5 inch' },
    { value: 1.5, label: '3 inch' },
    { value: 1.75, label: '3.5 inch' },
    { value: 2.0, label: '4 inch' },
    { value: 2.5, label: '5 inch' },
];

function selectColor(color: string) {
    store.setPipeColor(color);
    window.dispatchEvent(new CustomEvent('update-pipe-properties', { detail: { color } }));
    store.contextMenuActive = false;
}

function selectSize(size: number) {
    store.setPipeRadius(size);
    window.dispatchEvent(new CustomEvent('update-pipe-properties', { detail: { radius: size } }));
    store.contextMenuActive = false;
}
</script>

<template>
  <div v-show="store.contextMenuActive" 
       id="context-menu" 
       :style="{ left: store.contextMenuPosition.x + 'px', top: store.contextMenuPosition.y + 'px' }">
      
      <div class="menu-item has-submenu">
          Color <span style="float:right; margin-left: 10px;">▸</span>
          <div class="submenu-container" id="submenu-color">
              <div v-for="color in colors" :key="color.value" 
                   class="color-menu-item" 
                   @click.stop="selectColor(color.value)">
                  {{ color.label }}
              </div>
          </div>
      </div>
      
      <div class="menu-item has-submenu">
          Size <span style="float:right; margin-left: 10px;">▸</span>
          <div class="submenu-container" id="submenu-size">
              <div v-for="size in sizes" :key="size.label" 
                   class="size-menu-item" 
                   @click.stop="selectSize(size.value)">
                  {{ size.label }}
              </div>
          </div>
      </div>
  </div>
</template>

<style scoped>
#context-menu {
    position: absolute;
    background: white;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 4px;
    box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);
    z-index: 50;
}

.menu-item,
.size-menu-item,
.color-menu-item {
    padding: 6px 12px;
    cursor: pointer;
    font-size: 0.875rem;
    color: #475569;
    border-radius: 4px;
}

.menu-item:hover,
.size-menu-item:hover,
.color-menu-item:hover {
    background: #f1f5f9;
    color: #0f172a;
}

.has-submenu {
    position: relative;
}

.submenu-container {
    position: absolute;
    left: 100%;
    top: 0;
    display: none;
    background: white;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    padding: 4px;
    width: max-content;
    box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1);
    z-index: 60;
}

#submenu-size {
    max-height: 200px;
    overflow-y: auto;
}

.has-submenu:hover .submenu-container {
    display: block;
}
</style>
