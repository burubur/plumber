<script setup lang="ts">
import { usePlumberStore } from '../store/plumberStore';

const store = usePlumberStore();

// Google Material Design 400–600 tones — bright, vivid, and distinct
const colors = [
    // ── Plumbing system colors ────────────────────────────────────
    { value: '#ef5350', label: 'Hot Water',       group: 'Systems' },  // Red 400
    { value: '#42A5F5', label: 'Cold Water',      group: 'Systems' },  // Blue 400
    { value: '#AB47BC', label: 'Reclaimed',       group: 'Systems' },  // Purple 400
    { value: '#FFCA28', label: 'Gas',             group: 'Systems' },  // Amber 400
    { value: '#78909C', label: 'Vent / Waste',    group: 'Systems' },  // Blue-Grey 400

    // ── Google Material palette (extra colors) ────────────────────
    { value: '#26A69A', label: 'Teal',            group: 'Google' },   // Teal 400
    { value: '#66BB6A', label: 'Green',           group: 'Google' },   // Green 400
    { value: '#D4E157', label: 'Lime',            group: 'Google' },   // Lime 400
    { value: '#FF7043', label: 'Deep Orange',     group: 'Google' },   // Deep Orange 400
    { value: '#EC407A', label: 'Pink',            group: 'Google' },   // Pink 400
    { value: '#7E57C2', label: 'Deep Purple',     group: 'Google' },   // Deep Purple 400
    { value: '#29B6F6', label: 'Light Blue',      group: 'Google' },   // Light Blue 400
    { value: '#26C6DA', label: 'Cyan',            group: 'Google' },   // Cyan 400
    { value: '#FFA726', label: 'Orange',          group: 'Google' },   // Orange 400
    { value: '#8D6E63', label: 'Brown',           group: 'Google' },   // Brown 400
    { value: '#BDBDBD', label: 'Light Grey',      group: 'Google' },   // Grey 400
];

// Unique group order for rendering section dividers
const colorGroups = [...new Set(colors.map(c => c.group))];
function colorsInGroup(group: string) {
    return colors.filter(c => c.group === group);
}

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

function toggleXRay() {
    window.dispatchEvent(new CustomEvent('toggle-xray'));
    store.contextMenuActive = false;
}

function separateFace() {
    window.dispatchEvent(new CustomEvent('separate-face'));
    store.contextMenuActive = false;
}
</script>

<template>
  <div v-show="store.contextMenuActive" 
       id="context-menu" 
       :style="{ left: store.contextMenuPosition.x + 'px', top: store.contextMenuPosition.y + 'px' }">
      
      <template v-if="store.contextMenuTarget === 'pipe'">
          <div class="menu-item has-submenu">
              Color <span style="float:right; margin-left: 10px;">▸</span>
              <div class="submenu-container" id="submenu-color">
                  <template v-for="(group, gi) in colorGroups" :key="group">
                      <!-- Group divider line (skip first group) -->
                      <div v-if="gi > 0" class="color-group-divider"></div>
                      <!-- Group label -->
                      <div class="color-group-label">{{ group }}</div>
                      <!-- Color items in this group -->
                      <div
                        v-for="color in colorsInGroup(group)"
                        :key="color.value"
                        class="color-menu-item"
                        @click.stop="selectColor(color.value)"
                      >
                        <span class="color-swatch" :style="{ background: color.value }"></span>
                        {{ color.label }}
                      </div>
                  </template>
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
      </template>

      <template v-if="store.contextMenuTarget === 'structure' || store.contextMenuTarget === 'structure-face'">
          <div class="menu-item" @click.stop="toggleXRay">
              <span style="margin-right: 8px;">👻</span> Toggle X-Ray
          </div>
          <div v-if="store.contextMenuTarget === 'structure-face'" class="menu-item" @click.stop="separateFace">
              <span style="margin-right: 8px;">✂️</span> Separate Face
          </div>
      </template>
  </div>
</template>

<style scoped>
#context-menu {
    position: absolute;
    background: white;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    padding: 4px;
    box-shadow: 0 8px 24px -4px rgb(0 0 0 / 0.15), 0 0 0 1px rgb(0 0 0 / 0.05);
    z-index: 50;
    min-width: 130px;
}

.menu-item,
.size-menu-item,
.color-menu-item {
    padding: 6px 12px;
    cursor: pointer;
    font-size: 0.8125rem;
    color: #475569;
    border-radius: 5px;
}

.menu-item:hover,
.size-menu-item:hover,
.color-menu-item:hover {
    background: #f1f5f9;
    color: #0f172a;
}

/* ── Color swatch dot ──────────────────────────────────── */
.color-menu-item {
    display: flex;
    align-items: center;
    gap: 8px;
}

.color-swatch {
    display: inline-block;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    border: 1.5px solid rgba(0, 0, 0, 0.15);
    flex-shrink: 0;
}

/* ── Group label & divider ─────────────────────────────── */
.color-group-label {
    padding: 4px 12px 2px;
    font-size: 0.6875rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: #94a3b8;
    cursor: default;
    user-select: none;
}

.color-group-divider {
    height: 1px;
    background: #e2e8f0;
    margin: 4px 8px;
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
    border-radius: 8px;
    padding: 4px;
    width: max-content;
    min-width: 160px;
    box-shadow: 0 8px 24px -4px rgb(0 0 0 / 0.15), 0 0 0 1px rgb(0 0 0 / 0.05);
    z-index: 60;
}

#submenu-color {
    max-height: 280px;
    overflow-y: auto;
}

#submenu-size {
    max-height: 200px;
    overflow-y: auto;
}

.has-submenu:hover .submenu-container {
    display: block;
}
</style>
