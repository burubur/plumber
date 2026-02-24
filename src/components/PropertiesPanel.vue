<script setup lang="ts">
import { usePlumberStore } from '../store/plumberStore';
import { Focus, Eye, EyeOff } from 'lucide-vue-next';

const store = usePlumberStore();
const axes = [
  { id: 'x', label: 'X-Axis' },
  { id: 'y', label: 'Y-Axis' },
  { id: 'z', label: 'Z-Axis' },
  { id: 'f', label: 'Free' }
];

const systems = [
  { color: '#94a3b8', name: 'Vent / Waste', title: 'Vent / Waste (Gray)' },
  { color: '#ef4444', name: 'Hot Water', title: 'Hot Water (Red)' },
  { color: '#3b82f6', name: 'Cold Water', title: 'Cold Water (Blue)' },
  { color: '#10b981', name: 'Sanitary Waste', title: 'Sanitary Waste (Green)' }
];

const setFitting = (fittingType: string | null) => {
    window.dispatchEvent(new CustomEvent('update-pipe-properties', { detail: { fitting: fittingType } }));
};
</script>

<template>
  <div class="excalidraw-panel">
    <p class="status-hint">
        {{ store.statusText }}
    </p>
    
    <div class="axis-panel">
        <span v-for="axis in axes" 
              :key="axis.id" 
              class="axis-badge" 
              :class="{ active: store.activeAxis === axis.id }" 
              @click="store.setActiveAxis(axis.id as any)">
            {{ axis.label }}
        </span>
        <span class="hint">(Press X, Y, Z, or F to lock/unlock)</span>
        
        <span v-if="store.lengthBuffer.length > 0" class="length-panel">
            <span class="length-label">Length:</span>
            <span class="length-badge"><span>{{ store.lengthBuffer }}</span></span>
        </span>
    </div>

    <div class="divider"></div>

    <button class="tool-btn center-btn" @click="store.centerView()" title="Center View (C)">
        <Focus />
    </button>

    <div class="divider"></div>

    <div class="color-palette-container">
        <span class="systems-label">Systems:</span>
        <div class="color-palette">
            <div v-for="sys in systems" :key="sys.color" class="system-item">
                <button class="color-swatch"
                        :class="{ active: store.currentPipeColor === sys.color }"
                        :style="{ backgroundColor: sys.color }"
                        :title="sys.title"
                        @click="store.setPipeColor(sys.color)"></button>
                <button class="visibility-btn" 
                        :title="'Toggle Visibility'"
                        @click="store.toggleSystemVisibility(sys.color)">
                    <EyeOff v-if="store.hiddenSystems.has(sys.color)" />
                    <Eye v-else />
                </button>
            </div>
        </div>
    </div>

    <div v-if="store.hasVertexSelected" class="divider"></div>

    <div v-if="store.hasVertexSelected" class="fitting-panel">
        <span class="systems-label">Fitting:</span>
        <div class="fitting-buttons">
            <button class="fitting-btn" @click="setFitting(null)">Clear</button>
            <button class="fitting-btn" @click="setFitting('elbow')">Elbow</button>
            <button class="fitting-btn" @click="setFitting('tee')">Tee</button>
            <button class="fitting-btn" @click="setFitting('cross')">Cross</button>
            <button class="fitting-btn" @click="setFitting('reducer')">Reducer</button>
            <button class="fitting-btn" @click="setFitting('valve')">Valve</button>
            <button class="fitting-btn" @click="setFitting('faucetSocket')">Faucet Socket</button>
            <button class="fitting-btn" @click="setFitting('endCap')">End Cap</button>
        </div>
    </div>
  </div>
</template>

<style scoped>
.excalidraw-panel {
    position: absolute;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    pointer-events: auto;
    background: #ffffff;
    box-shadow:
        0 2px 4px rgba(0, 0, 0, 0.1),
        0 0 0 1px rgba(0, 0, 0, 0.05);
    border-radius: 8px;
    padding: 8px 16px;
    display: flex;
    flex-direction: row;
    align-items: center;
    gap: 16px;
    z-index: 10;
}

.status-hint {
    position: absolute;
    bottom: calc(100% + 12px);
    left: 50%;
    transform: translateX(-50%);
    font-size: 0.875rem;
    color: #1f2937;
    background: rgba(255, 255, 255, 0.9);
    padding: 6px 16px;
    border-radius: 20px;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    font-weight: 500;
    white-space: nowrap;
    backdrop-filter: blur(4px);
    pointer-events: none;
    margin: 0;
}

.axis-panel {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 0.875rem;
    color: #475569;
    font-weight: 600;
}

.axis-badge {
    padding: 2px 8px;
    border-radius: 4px;
    background-color: #f1f5f9;
    color: #94a3b8;
    border: 1px solid #cbd5e1;
    transition: all 0.2s;
    font-family: inherit;
    font-weight: 700;
    cursor: pointer;
}

.axis-badge.active {
    /* Using generic active state for now, will differentiate later or use standard colors */
    background-color: #eff6ff;
    color: #2563eb;
    border-color: #60a5fa;
}

/* Specific axis colors */
.axis-badge.active:nth-child(1) { background-color: #fee2e2; color: #dc2626; border-color: #f87171; } /* X */
.axis-badge.active:nth-child(2) { background-color: #dcfce7; color: #16a34a; border-color: #4ade80; } /* Y */
.axis-badge.active:nth-child(3) { background-color: #eff6ff; color: #2563eb; border-color: #60a5fa; } /* Z */
.axis-badge.active:nth-child(4) { background-color: #faf5ff; color: #9333ea; border-color: #c084fc; } /* F */


.hint {
    margin-left: 4px;
    font-size: 0.75rem;
    color: #94a3b8;
    font-weight: 400;
}

.length-panel {
    display: inline-flex;
    align-items: center;
    margin-left: 8px;
}

.length-label {
    font-size: 0.8rem;
    margin-right: 8px;
}

.length-badge {
    padding: 2px 8px;
    border-radius: 4px;
    background-color: #fffbeb;
    color: #d97706;
    border: 1px solid #fcd34d;
    font-family: inherit;
    font-weight: 700;
}

.divider {
    width: 1px;
    height: 24px;
    background-color: #e5e7eb;
    margin: 0 4px;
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
}

.center-btn {
    background: #f8fafc;
    border: 1px solid #cbd5e1;  
}
.center-btn:hover {
    background: #e2e8f0;
}

.color-palette-container {
    display: flex;
    align-items: center;
    gap: 8px;
}

.systems-label {
    font-size: 0.875rem;
    color: #475569;
    font-weight: 600;
}

.color-palette {
    display: flex;
    gap: 8px;
}

.system-item {
    display: flex;
    align-items: center;
    gap: 2px;
}

.color-swatch {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    border: 2px solid transparent;
    cursor: pointer;
    transition: transform 0.1s;
    padding: 0;
}

.color-swatch:hover {
    transform: scale(1.15);
}

.color-swatch.active {
    border-color: #0f172a !important;
}

.visibility-btn {
    background: none;
    border: none;
    padding: 2px;
    cursor: pointer;
    color: #475569;
    display: flex;
    align-items: center;
    justify-content: center;
}
.visibility-btn i {
    width: 14px;
    height: 14px;
}
</style>
