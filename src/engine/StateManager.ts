import * as THREE from 'three';
import { usePlumberStore } from '../store/plumberStore';
import { createStraightPipeMesh, disposePipeMesh } from './PipeGenerator';
import { PlumberEngine } from './PlumberEngine';
import { InteractionManager } from './InteractionManager';

export class StateManager {
    private engine: PlumberEngine;
    private im: InteractionManager;
    private store: ReturnType<typeof usePlumberStore>;
    private STORAGE_KEY = 'plumber_prototype_state';
    private actionHistory: any[] = [{ pipes: [], structures: [] }];
    private redoStack: any[] = [];

    constructor(engine: PlumberEngine, im: InteractionManager) {
        this.engine = engine;
        this.im = im;
        this.store = usePlumberStore();

        this.restoreFromStorage();
    }

    private persistToStorage(state: any) {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(state));
        } catch (e) {
            console.warn("Could not save to localStorage", e);
        }
    }

    private updateUndoRedoUI() {
        this.store.canUndo = this.actionHistory.length > 1;
        this.store.canRedo = this.redoStack.length > 0;
    }

    public autoConnectNetworkFittings() {
        function getKey(p: THREE.Vector3) { return `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`; }
        const segmentMap = new Map<string, number>();
        this.im.drawState.allPipes.forEach(group => {
            const pts = (group as any).sourcePoints as THREE.Vector3[];
            for (let i = 0; i < pts.length; i++) {
                const key = getKey(pts[i]!);
                let count = segmentMap.get(key) || 0;
                if (i > 0) count++;
                if (i < pts.length - 1) count++;
                segmentMap.set(key, count);
            }
        });

        let didModify = false;
        this.im.drawState.allPipes.forEach((group, idx) => {
            const pts = (group as any).sourcePoints as THREE.Vector3[];
            const baseColor = (group as any).materialColor;
            const radius = (group as any).pipeRadius || this.store.currentPipeRadius;
            const metaMap: any = { vertex: {}, edge: {} };

            group.children.forEach((c: any) => {
                if (c.userData.type === 'vertex') metaMap.vertex[c.userData.index] = { color: c.userData.color, fitting: c.userData.fitting };
                if (c.userData.type === 'edge') metaMap.edge[c.userData.startIndex] = { color: c.userData.color };
            });

            let groupModified = false;
            for (let i = 0; i < pts.length; i++) {
                const key = getKey(pts[i]!);
                const count = segmentMap.get(key);
                let currF = metaMap.vertex[i]?.fitting || 'joint';
                if (['joint', 'elbow', 'endCap', 'tee', 'cross', 'elbow90'].includes(currF)) {
                    let newF = currF;
                    if (count === 3) newF = 'tee';
                    else if (count! >= 4) newF = 'cross';
                    else if (count === 2 && (i > 0 && i < pts.length - 1)) newF = 'joint';

                    if (newF !== currF) {
                        if (!metaMap.vertex[i]) metaMap.vertex[i] = { color: baseColor };
                        metaMap.vertex[i].fitting = newF;
                        groupModified = true;
                    }
                }
            }
            if (groupModified) {
                this.engine.scene.remove(group);
                disposePipeMesh(group);
                const newPipe = createStraightPipeMesh(pts, baseColor, radius, metaMap);
                this.engine.scene.add(newPipe);
                this.im.drawState.allPipes[idx] = newPipe;
                didModify = true;
            }
        });
        return didModify;
    }

    public saveState() {
        this.autoConnectNetworkFittings();

        const pipes = this.im.drawState.allPipes.map(pipe => {
            const componentColors: any[] = [];
            pipe.children.forEach((c: any) => {
                if (c.userData.color || c.userData.fitting) {
                    componentColors.push({
                        type: c.userData.type,
                        index: c.userData.index,
                        startIndex: c.userData.startIndex,
                        color: c.userData.color,
                        fitting: c.userData.fitting
                    });
                }
            });

            return {
                points: (pipe as any).sourcePoints.map((p: any) => p.clone()),
                color: (pipe as any).materialColor,
                radius: (pipe as any).pipeRadius || this.store.currentPipeRadius,
                componentColors
            };
        });

        const structures = this.im.buildStructures.map((mesh: any) => ({
            type: mesh.userData.type,
            position: mesh.position.toArray(),
            rotation: mesh.rotation.toArray().slice(0, 3),
            scale: mesh.scale.toArray()
        }));

        const state = { pipes, structures };
        this.actionHistory.push(state);
        this.redoStack.length = 0;
        this.persistToStorage(state);
        this.updateUndoRedoUI();
    }

    public loadState(stateDef: any) {
        this.engine.transformControl.detach();

        this.im.drawState.allPipes.forEach(obj => {
            this.engine.scene.remove(obj);
            disposePipeMesh(obj);
        });
        this.im.drawState.allPipes.length = 0;

        this.im.buildStructures.forEach(obj => {
            this.engine.scene.remove(obj);
            if (obj.geometry) obj.geometry.dispose();
            if ((obj as any).material) (obj as any).material.dispose();
        });
        this.im.buildStructures.length = 0;

        const pipesToLoad = stateDef.pipes || [];
        pipesToLoad.forEach((pipeDef: any) => {
            if (pipeDef.points.length >= 2) {
                const metaMap: any = { vertex: {}, edge: {} };
                if (pipeDef.componentColors) {
                    pipeDef.componentColors.forEach((cc: any) => {
                        if (cc.type === 'vertex') metaMap.vertex[cc.index] = { color: cc.color, fitting: cc.fitting };
                        if (cc.type === 'edge') metaMap.edge[cc.startIndex] = { color: cc.color };
                    });
                }
                const newPipe = createStraightPipeMesh(pipeDef.points, pipeDef.color, pipeDef.radius, metaMap);
                this.engine.scene.add(newPipe);
                this.im.drawState.allPipes.push(newPipe);
            }
        });

        const structuresToLoad = stateDef.structures || [];
        structuresToLoad.forEach((sDef: any) => {
            let geo, mat;
            if (sDef.type === 'floor') {
                geo = new THREE.BoxGeometry(10, 0.2, 10);
                mat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.8 });
            } else {
                geo = new THREE.BoxGeometry(10, 3, 0.2);
                mat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.8 });
            }
            const mesh = new THREE.Mesh(geo, mat);
            mesh.position.fromArray(sDef.position);
            mesh.rotation.fromArray(sDef.rotation);
            mesh.scale.fromArray(sDef.scale);
            mesh.userData = { isStructure: true, type: sDef.type };
            this.engine.scene.add(mesh);
            this.im.buildStructures.push(mesh);
        });

        this.store.statusText = "Status: State restored.";
    }

    public restoreFromStorage() {
        try {
            const saved = localStorage.getItem(this.STORAGE_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                let reconstructed;
                if (Array.isArray(parsed)) {
                    const pipes = parsed.map(pipeDef => {
                        const isLegacy = Array.isArray(pipeDef) && !(pipeDef as any).color;
                        const pointsData = isLegacy ? pipeDef : (pipeDef as any).points;
                        const parsedPoints = pointsData.map((p: any) => new THREE.Vector3(p.x, p.y, p.z));
                        const color = isLegacy ? '#94a3b8' : (pipeDef as any).color;
                        return { points: parsedPoints, color: color, radius: (pipeDef as any).radius || this.store.currentPipeRadius, componentColors: (pipeDef as any).componentColors || [] };
                    });
                    reconstructed = { pipes: pipes, structures: [] };
                } else {
                    reconstructed = parsed;
                    reconstructed.pipes.forEach((p: any) => p.points = p.points.map((pt: any) => new THREE.Vector3(pt.x, pt.y, pt.z)));
                }

                this.actionHistory[0] = reconstructed;
                this.loadState(reconstructed);
                this.updateUndoRedoUI();
            }
        } catch (e) {
            console.warn("Could not load from localStorage", e);
        }
    }

    public abortCurrentDraw() {
        if (this.im.drawState.activePipe) { this.engine.scene.remove(this.im.drawState.activePipe); disposePipeMesh(this.im.drawState.activePipe); this.im.drawState.activePipe = null; }
        if (this.im.drawState.tempMarker) { this.engine.scene.remove(this.im.drawState.tempMarker); this.im.drawState.tempMarker.geometry!.dispose(); this.im.drawState.tempMarker = null; }
        if (this.im.drawState.ghostPipe) { this.engine.scene.remove(this.im.drawState.ghostPipe); this.im.drawState.ghostPipe.geometry!.dispose(); this.im.drawState.ghostPipe = null; }
        this.im.drawState.points = [];
    }

    public performUndo() {
        if (this.im.drawState.points.length > 0) {
            this.im.drawState.points.pop();
            this.store.lengthBuffer = '';

            if (this.im.drawState.points.length > 1) {
                if (this.im.drawState.activePipe) {
                    this.engine.scene.remove(this.im.drawState.activePipe);
                    disposePipeMesh(this.im.drawState.activePipe);
                }
                this.im.drawState.activePipe = createStraightPipeMesh(this.im.drawState.points, this.store.currentPipeColor, this.store.currentPipeRadius);
                this.engine.scene.add(this.im.drawState.activePipe);
                this.store.statusText = "Status: Last segment undone. Continue drawing or right-click to finish.";
            } else if (this.im.drawState.points.length === 1) {
                if (this.im.drawState.activePipe) {
                    this.engine.scene.remove(this.im.drawState.activePipe);
                    disposePipeMesh(this.im.drawState.activePipe);
                    this.im.drawState.activePipe = null;
                }
                if (!this.im.drawState.tempMarker) {
                    this.im.drawState.tempMarker = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 16), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
                    this.engine.scene.add(this.im.drawState.tempMarker);
                }
                this.im.drawState.tempMarker.position.copy(this.im.drawState.points[0]!);
                this.store.statusText = "Status: Last segment undone. Only start node remains.";
            } else {
                this.abortCurrentDraw();
                this.store.statusText = "Status: Start node undone. Click grid to start again.";
            }
            return;
        }
        if (this.actionHistory.length > 1) {
            const currentState = this.actionHistory.pop();
            this.redoStack.push(currentState);
            const prevState = this.actionHistory[this.actionHistory.length - 1];
            this.loadState(prevState);
            this.updateUndoRedoUI();
            this.persistToStorage(prevState);
        }
    }

    public performRedo() {
        if (this.redoStack.length > 0) {
            if (this.im.drawState.points.length > 0) this.abortCurrentDraw();
            const nextState = this.redoStack.pop();
            this.actionHistory.push(nextState);
            this.loadState(nextState);
            this.updateUndoRedoUI();
            this.persistToStorage(nextState);
        }
    }
}
