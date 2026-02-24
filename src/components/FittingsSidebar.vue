<script setup lang="ts">
import { usePlumberStore } from '../store/plumberStore';

const store = usePlumberStore();

const fittings = [
    { id: null,            label: 'Auto',          icon: '⚙️',  desc: 'Let engine decide' },
    { id: 'elbow',         label: 'Elbow 90°',     icon: '↩️',  desc: '90-degree elbow' },
    { id: 'elbow45',       label: 'Elbow 45°',     icon: '↰',   desc: '45-degree elbow' },
    { id: 'tee',           label: 'Tee',            icon: '⊤',   desc: 'T-junction fitting' },
    { id: 'cross',         label: 'Cross',          icon: '✚',   desc: '4-way cross fitting' },
    { id: 'reducer',       label: 'Reducer',        icon: '▷',   desc: 'Diameter reducer' },
    { id: 'union',         label: 'Union',          icon: '⊙',   desc: 'Detachable union' },
    { id: 'valve',         label: 'Ball Valve',     icon: '🔵',  desc: 'Ball valve (shutoff)' },
    { id: 'faucetSocket',  label: 'Faucet Socket',  icon: '🚿',  desc: 'Faucet / outlet' },
    { id: 'endCap',        label: 'End Cap',        icon: '⬜',  desc: 'Terminate a pipe end' },
];

function applyFitting(id: string | null) {
    if (!store.hasVertexSelected) return;
    window.dispatchEvent(new CustomEvent('update-pipe-properties', { detail: { fitting: id } }));
}
</script>

<template>
    <aside class="fittings-sidebar">
        <div class="sidebar-header">
            <span class="sidebar-title">Fittings</span>
            <span class="sidebar-hint" v-if="!store.hasVertexSelected">Select a joint</span>
        </div>

        <div class="fittings-list">
            <button
                v-for="f in fittings"
                :key="String(f.id)"
                class="fitting-card"
                :class="{ disabled: !store.hasVertexSelected }"
                :disabled="!store.hasVertexSelected"
                :title="f.desc"
                @click="applyFitting(f.id)"
            >
                <span class="fitting-icon">{{ f.icon }}</span>
                <span class="fitting-label">{{ f.label }}</span>
            </button>
        </div>
    </aside>
</template>

<style scoped>
.fittings-sidebar {
    position: absolute;
    top: 50%;
    left: 16px;
    transform: translateY(-50%);
    pointer-events: auto;
    background: #ffffff;
    box-shadow:
        0 4px 16px rgba(0, 0, 0, 0.1),
        0 0 0 1px rgba(0, 0, 0, 0.06);
    border-radius: 12px;
    padding: 10px 8px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    z-index: 10;
    width: 112px;
}

.sidebar-header {
    display: flex;
    flex-direction: column;
    align-items: center;
    padding-bottom: 6px;
    border-bottom: 1px solid #e5e7eb;
    margin-bottom: 2px;
    gap: 2px;
}

.sidebar-title {
    font-size: 0.7rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #6b7280;
}

.sidebar-hint {
    font-size: 0.65rem;
    color: #d1d5db;
    font-style: italic;
}

.fittings-list {
    display: flex;
    flex-direction: column;
    gap: 3px;
}

.fitting-card {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 6px 8px;
    border-radius: 7px;
    border: 1.5px solid transparent;
    background: #f9fafb;
    cursor: pointer;
    transition: background 0.12s, border-color 0.12s, transform 0.1s;
    text-align: left;
    width: 100%;
}

.fitting-card:hover:not(.disabled) {
    background: #eff6ff;
    border-color: #93c5fd;
    transform: translateX(2px);
}

.fitting-card:active:not(.disabled) {
    transform: scale(0.97) translateX(2px);
    background: #dbeafe;
}

.fitting-card.disabled {
    opacity: 0.35;
    cursor: not-allowed;
}

.fitting-icon {
    font-size: 14px;
    width: 18px;
    text-align: center;
    flex-shrink: 0;
}

.fitting-label {
    font-size: 0.72rem;
    font-weight: 600;
    color: #374151;
    line-height: 1.2;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
</style>
