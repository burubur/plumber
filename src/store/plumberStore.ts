import { defineStore } from 'pinia';

export const usePlumberStore = defineStore('plumber', {
    state: () => ({
        appMode: 'draw', // 'draw', 'select', 'guide'
        currentPipeRadius: 0.25,
        currentPipeColor: '#ef4444', // Hot Water
        isDrawing: false,
        isBoxSelecting: false,
        contextMenuActive: false,
        contextMenuPosition: { x: 0, y: 0 },
        contextMenuTarget: 'pipe' as 'pipe' | 'structure' | 'structure-face',
        tooltipVisible: false,
        tooltipPosition: { x: 0, y: 0 },
        tooltipText: '',
        hasVertexSelected: false,

        // UI state
        activeAxis: 'x' as 'x' | 'y' | 'z' | 'f',
        lengthBuffer: '',
        hiddenSystems: new Set<string>(),

        // Status text
        statusText: 'Status: Ready. Draw a pipe.',
        canUndo: false,
        canRedo: false,
        aaa           aaa    aa                                          aaaaaaaa aaaa a aa a a a a aaaaa
        isWireframeMode: false,

        // Selection depth mode (toggled by Tab key)
        // false = Object Mode: clicks select whole pipe groups
        // true  = Edit Mode:   clicks select individual joints / segments
        isEditMode: false,
        subSelectionMode: 'face' as 'vertex' | 'edge' | 'face', // 1=vertex, 2=edge, 3=face

        // Simple arrays/objects that don't need deep reactivity can be kept out of state, 
        // or stored as opaque objects if needed by the UI. For performance with Three.js objects,
        // we often store them outside Pinia or mark them as shallowRef if needed.
    }),
    actions: {
        setAppMode(mode: 'draw' | 'select' | 'guide') {
            this.appMode = mode;

            if (mode === 'draw') this.statusText = 'Status: Draw Mode. Click to set start point.';
            if (mode === 'select') this.statusText = 'Status: Select Mode. Click a pipe or drag to box select.';
            if (mode === 'guide') this.statusText = 'Status: Guide Mode. Click to place a guide point.';
        },
        setPipeRadius(radius: number) {
            this.currentPipeRadius = radius;
        },
        setPipeColor(color: string) {
            this.currentPipeColor = color;
        },
        toggleSystemVisibility(colorHex: string) {
            if (this.hiddenSystems.has(colorHex)) {
                this.hiddenSystems.delete(colorHex);
            } else {
                this.hiddenSystems.add(colorHex);
            }
        },
        setActiveAxis(axis: 'x' | 'y' | 'z' | 'f') {
            this.activeAxis = axis;
        },
        centerView() {
            window.dispatchEvent(new CustomEvent('plumber-center-view'));
        }
    }
});
