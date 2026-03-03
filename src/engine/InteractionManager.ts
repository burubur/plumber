import * as THREE from 'three';
import { PlumberEngine } from './PlumberEngine';
import { usePlumberStore } from '../store/plumberStore';
import { createStraightPipeMesh, disposePipeMesh } from './PipeGenerator';
import { StateManager } from './StateManager';
import { resolveTopology } from './TopologySolver';

export class InteractionManager {
    private engine: PlumberEngine;
    private store: ReturnType<typeof usePlumberStore>;

    private raycaster = new THREE.Raycaster();
    private mouse = new THREE.Vector2();
    private geometryPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    public drawState = {
        points: [] as THREE.Vector3[],
        tempMarker: null as THREE.Mesh | null,
        ghostPipe: null as THREE.Mesh | null,
        activePipe: null as THREE.Group | null,
        allPipes: [] as THREE.Group[]
    };

    private guideState = {
        activeLines: [] as THREE.LineSegments[],
        startPoint: null as THREE.Vector3 | null,
        ghostLine: null as THREE.LineSegments | null
    };
    private previousHoveredElement: { mesh: THREE.Mesh | THREE.LineSegments | THREE.Points, material: THREE.Material | THREE.Material[] } | null = null;

    private activeFaceGizmo: THREE.Mesh | null = null;
    private startingFaceGizmoPos: THREE.Vector3 = new THREE.Vector3();
    private startingFaceGizmoMatrix: THREE.Matrix4 = new THREE.Matrix4();
    private activeFaceIndices: number[] = [];
    private originalBoxVertices: Float32Array | null = null;

    private lastIntersectPoint: THREE.Vector3 | null = null;

    private isBoxSelecting = false;
    private boxStartPos = new THREE.Vector2();
    private lastClickTime: number = 0;
    private clickCount: number = 0;
    private isWireframeMode: boolean = false;
    private sharedWireframeMaterial = new THREE.MeshBasicMaterial({ color: 0x888888, wireframe: true, transparent: true, opacity: 0.3 });
    private structureInvisibleMaterial: THREE.Material | null = null;
    public buildStructures: THREE.Mesh[] = [];
    public selectedElements: { pipeGroup?: THREE.Group, object?: THREE.Object3D, type: string, index?: number, startIndex?: number, endIndex?: number }[] = [];
    private activeBlinkingMeshes: THREE.Object3D[] = [];

    // ── Chord key state ───────────────────────────────────────────────────────
    // Pressing two axis keys quickly (≤400 ms) selects a plane + direction:
    //   Z→X  =  XY floor plane, X direction   (same as plain X)
    //   Z→Y  =  XY floor plane, Y direction   (same as plain Y)
    //   X→Y  =  YZ side-wall plane, Y direction   (NEW)
    //   X→Z  =  YZ side-wall plane, Z direction   (NEW)
    //   Y→X  =  XZ back-wall plane, X direction   (NEW)
    //   Y→Z  =  XZ back-wall plane, Z direction   (NEW)
    // A single key alone falls back to existing single-axis behavior.
    private chordFirstKey: 'x' | 'y' | 'z' | null = null;
    private chordTimer: ReturnType<typeof setTimeout> | null = null;
    private readonly CHORD_MS = 400; // maximum gap between first and second key

    // Extended draw mode: null = use store.activeAxis only (legacy modes)
    // Values align with the chord table above.
    private drawConstraint: 'xy-x' | 'xy-y' | 'yz-y' | 'yz-z' | 'xz-x' | 'xz-z' | null = null;

    private selectionBoxEl: HTMLElement | null = null;
    public stateManager!: StateManager;

    constructor(engine: PlumberEngine) {
        this.engine = engine;
        this.store = usePlumberStore();
        // Raise Points threshold so wireframe joint dots are reliably selectable by click
        this.raycaster.params.Points = { threshold: 0.25 };

        // Try creating standard DOM selection box if it doesn't exist
        this.selectionBoxEl = document.getElementById('selection-box');
        if (!this.selectionBoxEl) {
            this.selectionBoxEl = document.createElement('div');
            this.selectionBoxEl.id = 'selection-box';
            this.selectionBoxEl.style.position = 'absolute';
            this.selectionBoxEl.style.backgroundColor = 'rgba(79, 70, 229, 0.2)';
            this.selectionBoxEl.style.border = '1px solid #4f46e5';
            this.selectionBoxEl.style.display = 'none';
            this.selectionBoxEl.style.pointerEvents = 'none';
            this.selectionBoxEl.style.zIndex = '100';
            document.body.appendChild(this.selectionBoxEl);
        }

        this.onPointerMove = this.onPointerMove.bind(this);
        this.onPointerDown = this.onPointerDown.bind(this);
        this.onPointerUp = this.onPointerUp.bind(this);
        this.onKeyDown = this.onKeyDown.bind(this);
        this.handlePipePropertiesUpdate = this.handlePipePropertiesUpdate.bind(this);
        this.handleAddStructure = this.handleAddStructure.bind(this);
        this.handleToggleXRay = this.handleToggleXRay.bind(this);
        this.handleSeparateFace = this.handleSeparateFace.bind(this);
        this.performUndo = this.performUndo.bind(this);
        this.performRedo = this.performRedo.bind(this);
        this.onContextMenu = this.onContextMenu.bind(this);
        this.centerView = this.centerView.bind(this);

        window.addEventListener('pointermove', this.onPointerMove);
        window.addEventListener('pointerdown', this.onPointerDown);
        window.addEventListener('pointerup', this.onPointerUp);
        this.engine.transformControl.addEventListener('change', () => {
            if (this.engine.transformControl.dragging && this.activeFaceGizmo && this.selectedElements.length > 0) {
                this.updateExtrusionFromGizmo();
            }
        });

        window.addEventListener('keydown', this.onKeyDown);
        this.engine.renderer.domElement.addEventListener("contextmenu", this.onContextMenu);
        window.addEventListener('update-pipe-properties', this.handlePipePropertiesUpdate as EventListener);
        window.addEventListener('add-structure', this.handleAddStructure as EventListener);
        window.addEventListener('toggle-xray', this.handleToggleXRay as EventListener);
        window.addEventListener('separate-face', this.handleSeparateFace as EventListener);
        window.addEventListener('plumber-undo', this.performUndo);
        window.addEventListener('plumber-redo', this.performRedo);
        window.addEventListener('plumber-center-view', this.centerView);

        // State Manager initialization must happen after other setups so arrays are ready
        setTimeout(() => {
            this.stateManager = new StateManager(this.engine, this);
        }, 10);
    }

    private performUndo() {
        if (this.stateManager) this.stateManager.performUndo();
    }

    private performRedo() {
        if (this.stateManager) this.stateManager.performRedo();
    }

    private justDraggedGizmo = false;
    private handleAddStructure(event: CustomEvent) {
        const type = event.detail.type;
        let geo = new THREE.BoxGeometry(10, 10, 10);

        // Keep standard materials, but ensure it's DoubleSide for face-slicing
        let mat = new THREE.MeshStandardMaterial({
            color: 0x94a3b8,
            transparent: true,
            opacity: 0.8,
            side: THREE.DoubleSide
        });

        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(0, 5, 0);
        mesh.userData = { isStructure: true, type: type };

        this.engine.scene.add(mesh);
        this.buildStructures.push(mesh);
        this.store.statusText = `Status: Added Extrudable Box. Switch to Select mode to Edit/Delete.`;
        if (this.stateManager) this.stateManager.saveState();
    }

    private handleToggleXRay() {
        let anyChanged = false;
        this.engine.scene.traverse((child) => {
            if (child instanceof THREE.Mesh && child.userData && child.userData.isStructure) {
                if (child.material) {
                    const materials = Array.isArray(child.material) ? child.material : [child.material];
                    materials.forEach(mat => {
                        if (mat.transparent !== undefined) {
                            mat.transparent = true;
                            // Toggle between 0.8 and 0.3
                            mat.opacity = mat.opacity < 0.5 ? 0.8 : 0.3;
                            if (mat.opacity === 0.3) {
                                mat.depthWrite = false;
                            } else {
                                mat.depthWrite = true;
                            }
                            mat.needsUpdate = true;
                            anyChanged = true;
                        }
                    });
                }
            }
        });

        if (anyChanged) {
            this.store.statusText = 'Status: Toggled X-Ray Mode for structures.';
        }
    }

    private handleSeparateFace() {
        if (!this.store.isEditMode || this.store.subSelectionMode !== 'face' || this.selectedElements.length === 0 || this.activeFaceIndices.length === 0) return;
        const struct = this.selectedElements[0].object as THREE.Mesh;
        if (!struct || !struct.userData.isStructure) return;

        const geo = struct.geometry as THREE.BufferGeometry;
        const posAttr = geo.getAttribute('position');
        const normAttr = geo.getAttribute('normal');

        // Extract vertices for the new face
        const newPositions: number[] = [];
        const newNormals: number[] = [];
        const indexAttr = geo.getIndex();

        // Find all triangles that are fully within the activeFaceIndices
        const trianglesCount = indexAttr ? indexAttr.count / 3 : posAttr.count / 3;
        for (let t = 0; t < trianglesCount; t++) {
            const a = indexAttr ? indexAttr.getX(t * 3) : t * 3;
            const b = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
            const c = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
            if (this.activeFaceIndices.includes(a) && this.activeFaceIndices.includes(b) && this.activeFaceIndices.includes(c)) {
                newPositions.push(
                    posAttr.getX(a), posAttr.getY(a), posAttr.getZ(a),
                    posAttr.getX(b), posAttr.getY(b), posAttr.getZ(b),
                    posAttr.getX(c), posAttr.getY(c), posAttr.getZ(c)
                );
                if (normAttr) {
                    newNormals.push(
                        normAttr.getX(a), normAttr.getY(a), normAttr.getZ(a),
                        normAttr.getX(b), normAttr.getY(b), normAttr.getZ(b),
                        normAttr.getX(c), normAttr.getY(c), normAttr.getZ(c)
                    );
                }
            }
        }

        if (newPositions.length === 0) return;

        const newGeo = new THREE.BufferGeometry();
        newGeo.setAttribute('position', new THREE.Float32BufferAttribute(newPositions, 3));
        if (newNormals.length > 0) {
            newGeo.setAttribute('normal', new THREE.Float32BufferAttribute(newNormals, 3));
        } else {
            newGeo.computeVertexNormals();
        }

        const newMat = new THREE.MeshStandardMaterial({
            color: 0x94a3b8,
            transparent: true,
            opacity: 0.8,
            side: THREE.DoubleSide
        });

        const newMesh = new THREE.Mesh(newGeo, newMat);
        newMesh.position.copy(struct.position);
        newMesh.quaternion.copy(struct.quaternion);
        newMesh.scale.copy(struct.scale);
        newMesh.userData = { isStructure: true, type: 'box' };

        this.engine.scene.add(newMesh);
        this.buildStructures.push(newMesh);

        this.store.statusText = 'Status: Face separated into new structure boundary. Select it to edit.';
        if (this.stateManager) this.stateManager.saveState();

        // Deselect so we can edit it clearly
        this.selectedElements = [];
        this.engine.transformControl.detach();
        this.updateSelectionState();
    }

    public setJustDraggedGizmo(val: boolean) {
        this.justDraggedGizmo = val;

        if (val && this.activeFaceGizmo && this.selectedElements.length > 0) {
            const struct = this.selectedElements[0].object as THREE.Mesh;
            if (struct && struct.userData.isStructure) {
                this.activeFaceGizmo.updateMatrixWorld(true);
                this.startingFaceGizmoPos.copy(this.activeFaceGizmo.position);
                this.startingFaceGizmoMatrix.copy(this.activeFaceGizmo.matrixWorld);
                const posAttr = struct.geometry.getAttribute('position');
                if (posAttr) {
                    this.originalBoxVertices = new Float32Array(posAttr.array);
                }
            }
        }

        if (!val && this.stateManager) {
            // Need to update normals after completing a drag
            if (this.activeFaceGizmo && this.selectedElements.length > 0) {
                const struct = this.selectedElements[0].object as THREE.Mesh;
                if (struct && struct.userData.isStructure && struct.geometry) {
                    struct.geometry.computeBoundingBox();
                    struct.geometry.computeBoundingSphere();
                    struct.geometry.computeVertexNormals();
                }
            }
            this.stateManager.saveState();
        }
    }

    private updateExtrusionFromGizmo() {
        if (!this.activeFaceGizmo || this.selectedElements.length === 0 || !this.originalBoxVertices) return;
        const struct = this.selectedElements[0].object as THREE.Mesh;
        if (!struct || !struct.userData.isStructure) return;

        this.activeFaceGizmo.updateMatrixWorld(true);

        // Gizmo moved in world space. Calculate transform from old gizmo to new gizmo in world space.
        const oldGizmoWorldInverse = new THREE.Matrix4().copy(this.startingFaceGizmoMatrix).invert();
        const transformWorld = new THREE.Matrix4().multiplyMatrices(this.activeFaceGizmo.matrixWorld, oldGizmoWorldInverse);

        // Map world-space transform to struct's local space
        const boxMatrixWorldInverse = new THREE.Matrix4().copy(struct.matrixWorld).invert();
        const localTransform = new THREE.Matrix4()
            .multiplyMatrices(boxMatrixWorldInverse, transformWorld)
            .multiply(struct.matrixWorld);

        const geo = struct.geometry as THREE.BufferGeometry;
        const posAttribute = geo.getAttribute('position');
        const posArray = posAttribute.array as Float32Array;

        const v = new THREE.Vector3();

        // Apply local transform to only the active face vertices
        for (let i = 0; i < this.activeFaceIndices.length; i++) {
            const vIdx = this.activeFaceIndices[i];
            v.set(
                this.originalBoxVertices[vIdx * 3],
                this.originalBoxVertices[vIdx * 3 + 1],
                this.originalBoxVertices[vIdx * 3 + 2]
            );
            v.applyMatrix4(localTransform);
            posArray[vIdx * 3] = v.x;
            posArray[vIdx * 3 + 1] = v.y;
            posArray[vIdx * 3 + 2] = v.z;
        }

        posAttribute.needsUpdate = true;
        this.updateStructureVisuals();
    }

    private centerView() {
        if (this.drawState.allPipes.length === 0 && this.buildStructures.length === 0) {
            this.engine.camera.position.set(10, 10, 10);
            this.engine.controls.target.set(0, 0, 0);
        } else {
            const box = new THREE.Box3();
            this.drawState.allPipes.forEach(p => box.expandByObject(p));
            this.buildStructures.forEach(b => box.expandByObject(b));

            const center = new THREE.Vector3();
            box.getCenter(center);

            const size = new THREE.Vector3();
            box.getSize(size);

            const maxDim = Math.max(size.x, size.y, size.z);
            const fov = this.engine.camera.fov * (Math.PI / 180);

            let dist = Math.abs(maxDim / Math.sin(fov / 2));
            if (dist < 5) dist = 5; // minimum distance

            this.engine.camera.position.copy(center).add(new THREE.Vector3(dist, dist, dist));
            this.engine.controls.target.copy(center);
        }
        this.engine.camera.updateProjectionMatrix();
        this.engine.controls.update();
    }

    public update() {
        if (this.activeBlinkingMeshes.length > 0) {
            const time = Date.now();
            // Solid mode: pronounced pulse between 0.2 and 1.0
            const solidOpacity = 0.2 + 0.8 * ((Math.sin(time / 150) + 1) / 2);
            // Wireframe mode: wide pulse between 0.15 and 1.0 so thin lines/dots are clearly visible
            const wireOpacity = 0.15 + 0.85 * ((Math.sin(time / 150) + 1) / 2);

            this.activeBlinkingMeshes.forEach(mesh => {
                const isWire = !!(mesh as any).userData?.isWireframeVisual;
                const opacity = isWire ? wireOpacity : solidOpacity;
                const materials = Array.isArray((mesh as any).material) ? (mesh as any).material : [(mesh as any).material];
                materials.forEach((mat: any) => {
                    const material = mat as THREE.Material;
                    if (material) {
                        material.transparent = true;
                        material.opacity = opacity;
                    }
                });
            });
        }
    }

    private updateSelectionState() {
        this.store.hasVertexSelected = this.selectedElements.some(el => el.type === 'vertex');

        // ── Drive orbit pivot from selection ─────────────────────────────────────
        // Keeps the camera's orbit center aligned with whatever is selected so
        // two-finger swipe always revolves around the selected object(s).
        // On empty selection the pivot smoothly returns to world origin.
        if (this.selectedElements.length === 0) {
            this.engine.pivotTo(new THREE.Vector3(0, 0, 0));
        } else {
            const box = new THREE.Box3();
            this.selectedElements.forEach(s => {
                const obj = s.object ?? s.pipeGroup;
                if (obj) box.expandByObject(obj);
            });
            if (!box.isEmpty()) {
                const centre = new THREE.Vector3();
                box.getCenter(centre);
                this.engine.pivotTo(centre);
            }
        }

        // Reset previously blinking meshes back to full opacity
        this.activeBlinkingMeshes.forEach(mesh => {
            const materials = Array.isArray((mesh as any).material) ? (mesh as any).material : [(mesh as any).material];
            materials.forEach((mat: any) => {
                const material = mat as THREE.Material;
                if (material) material.opacity = 1.0;
            });
        });
        this.activeBlinkingMeshes = [];

        // ── Enroll selected meshes for blinking ──────────────────────────────────
        // For each selected element we enroll BOTH the solid mesh AND its wireframe
        // sibling so the blink is visible in Solid mode AND Wireframe mode without
        // any extra branch on the current render toggle.
        this.selectedElements.forEach(s => {
            if (!s.pipeGroup) {
                // Structure / guide — blink the object directly if present
                if (s.object && (s.object instanceof THREE.Mesh || s.object instanceof THREE.Points))
                    this.activeBlinkingMeshes.push(s.object);
                return;
            }

            const group = s.pipeGroup;

            // Helper: add a child (or its sub-children for Group fittings) to the blink list
            const enroll = (child: THREE.Object3D) => {
                if (child instanceof THREE.Mesh || child instanceof THREE.Points || child instanceof THREE.Line) {
                    this.activeBlinkingMeshes.push(child);
                } else if (child instanceof THREE.Group) {
                    // Compound fittings (valve body+wheel, elbow sub-meshes, etc.)
                    child.children.forEach(sub => {
                        if (sub instanceof THREE.Mesh || sub instanceof THREE.Points)
                            this.activeBlinkingMeshes.push(sub);
                    });
                }
            };

            // Walk every child of the group — collect matching sub-element (solid + wireframe sibling)
            group.children.forEach(child => {
                const ud = child.userData;
                if (!ud?.type) return;

                const isVertex = ud.type === 'vertex';
                const isEdge = ud.type === 'edge';

                const matchesVertex = isVertex && s.type === 'vertex' && ud.index === s.index;
                const matchesEdge = isEdge && s.type === 'edge' &&
                    ud.startIndex === s.startIndex &&
                    ud.endIndex === s.endIndex;

                if (matchesVertex || matchesEdge) {
                    enroll(child); // enroll regardless of visibility / render mode
                }
            });
        });

        this.updateStructureVisuals();
    }

    private updateStructureVisuals() {
        this.buildStructures.forEach(struct => {
            let edges = struct.children.find(c => c.userData.isStructureEdges) as THREE.LineSegments;
            let vertices = struct.children.find(c => c.userData.isStructureVertices) as THREE.Points;

            if (!edges) {
                const edgesGeo = new THREE.EdgesGeometry(struct.geometry);
                const edgesMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthTest: false });
                edges = new THREE.LineSegments(edgesGeo, edgesMat);
                edges.userData = { isStructureEdges: true };
                edges.renderOrder = 1;
                struct.add(edges);
            } else {
                edges.geometry.dispose();
                edges.geometry = new THREE.EdgesGeometry(struct.geometry);
            }

            if (!vertices) {
                const posGeo = new THREE.BufferGeometry();
                posGeo.setAttribute('position', struct.geometry.getAttribute('position'));
                const vertMat = new THREE.PointsMaterial({ color: 0xef4444, size: 0.5, sizeAttenuation: true, depthTest: false });
                vertices = new THREE.Points(posGeo, vertMat);
                vertices.userData = { isStructureVertices: true };
                vertices.renderOrder = 2;
                struct.add(vertices);
            } else {
                vertices.geometry.setAttribute('position', struct.geometry.getAttribute('position'));
            }

            const isSelected = this.selectedElements.some(e => e.object === struct || e.object === edges || e.object === vertices);
            const showElements = this.isWireframeMode || (this.store.isEditMode && isSelected);

            if (showElements) {
                edges.visible = this.store.subSelectionMode === 'edge' || this.store.subSelectionMode === 'face' || this.isWireframeMode;
                vertices.visible = this.store.subSelectionMode === 'vertex' || (this.isWireframeMode && this.store.isEditMode);

                if (this.isWireframeMode) {
                    edges.visible = true;
                }
            } else {
                edges.visible = false;
                vertices.visible = false;
            }

            // Selection Highlight
            let highlight = struct.children.find(c => c.userData.isActiveSelectionHighlight) as THREE.Points | THREE.LineSegments | THREE.Mesh;
            if (highlight) {
                struct.remove(highlight);
                highlight.geometry.dispose();
                (highlight.material as THREE.Material).dispose();
            }

            if (isSelected && this.store.isEditMode && this.activeFaceIndices.length > 0 && this.selectedElements[0]?.object === struct) {
                const posAttr = struct.geometry.getAttribute('position');

                if (this.store.subSelectionMode === 'vertex') {
                    const pts: THREE.Vector3[] = [];
                    this.activeFaceIndices.forEach(idx => pts.push(new THREE.Vector3().fromBufferAttribute(posAttr, idx)));
                    const hGeo = new THREE.BufferGeometry().setFromPoints(pts);
                    const hMat = new THREE.PointsMaterial({ color: 0xffa500, size: 0.8, sizeAttenuation: true, depthTest: false, transparent: true });
                    const pHighlight = new THREE.Points(hGeo, hMat);
                    pHighlight.userData = { isActiveSelectionHighlight: true };
                    pHighlight.renderOrder = 3;
                    struct.add(pHighlight);
                } else if (this.store.subSelectionMode === 'edge') {
                    const uniquePts: THREE.Vector3[] = [];
                    this.activeFaceIndices.forEach(idx => {
                        const p = new THREE.Vector3().fromBufferAttribute(posAttr, idx);
                        if (!uniquePts.some(up => up.distanceToSquared(p) < 0.001)) uniquePts.push(p);
                    });
                    if (uniquePts.length >= 2) {
                        const hGeo = new THREE.BufferGeometry().setFromPoints(uniquePts.slice(0, 2));
                        const hMat = new THREE.LineBasicMaterial({ color: 0xffa500, transparent: true, opacity: 0.9, depthTest: false });
                        const lHighlight = new THREE.LineSegments(hGeo, hMat);
                        lHighlight.userData = { isActiveSelectionHighlight: true };
                        lHighlight.renderOrder = 3;
                        struct.add(lHighlight);
                    }
                } else if (this.store.subSelectionMode === 'face') {
                    const hPts: number[] = [];
                    const indexAttr = struct.geometry.getIndex();
                    const trianglesCount = indexAttr ? indexAttr.count / 3 : posAttr.count / 3;

                    for (let t = 0; t < trianglesCount; t++) {
                        const indices = indexAttr ? [indexAttr.getX(t * 3), indexAttr.getX(t * 3 + 1), indexAttr.getX(t * 3 + 2)] : [t * 3, t * 3 + 1, t * 3 + 2];
                        if (indices.every(idx => this.activeFaceIndices.includes(idx))) {
                            indices.forEach(idx => {
                                hPts.push(posAttr.getX(idx), posAttr.getY(idx), posAttr.getZ(idx));
                            });
                        }
                    }

                    if (hPts.length > 0) {
                        const hGeo = new THREE.BufferGeometry();
                        hGeo.setAttribute('position', new THREE.Float32BufferAttribute(hPts, 3));
                        const hMat = new THREE.MeshBasicMaterial({ color: 0xffa500, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthTest: false });
                        const fHighlight = new THREE.Mesh(hGeo, hMat);
                        fHighlight.userData = { isActiveSelectionHighlight: true };
                        fHighlight.renderOrder = 3;
                        struct.add(fHighlight);
                    }
                }
            }
        });
    }

    private buildInfiniteLine(point: THREE.Vector3, axisCode: string) {
        const size = 10000;
        const pts = [];
        if (axisCode === 'x') {
            pts.push(new THREE.Vector3(point.x - size, point.y, point.z));
            pts.push(new THREE.Vector3(point.x + size, point.y, point.z));
        } else if (axisCode === 'y') {
            pts.push(new THREE.Vector3(point.x, point.y - size, point.z));
            pts.push(new THREE.Vector3(point.x, point.y + size, point.z));
        } else if (axisCode === 'z') {
            pts.push(new THREE.Vector3(point.x, point.y, point.z - size));
            pts.push(new THREE.Vector3(point.x, point.y, point.z + size));
        }
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const guideMaterial = new THREE.LineDashedMaterial({ color: 0x94a3b8, dashSize: 0.5, gapSize: 0.5 });
        const line = new THREE.LineSegments(geo, guideMaterial);
        line.userData = { type: 'guide' };
        line.computeLineDistances();
        return line;
    }

    private getIntersectPoint(event: PointerEvent): THREE.Vector3 | null {
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
        this.raycaster.setFromCamera(this.mouse, this.engine.camera);

        const intersectPoint = new THREE.Vector3();

        if (this.drawState.points.length === 0 && !this.guideState.startPoint) {
            const camDir = this.engine.camera.getWorldDirection(new THREE.Vector3());

            // ── Inferred drawing plane (SketchUp-style) ──────────────────────────────
            // Choose the projection plane based on the camera's viewing angle relative
            // to the world Z axis:
            //   • |camDir.z| < 0.3  → camera is looking mostly sideways (within ~17° of
            //     horizontal). Project onto a VERTICAL plane facing the camera so the
            //     cursor naturally tracks the elevation the user is looking at. Elevated
            //     joints (non-zero Z) become reachable without changing the active axis.
            //   • |camDir.z| ≥ 0.3  → camera is more top-down. Keep the standard
            //     horizontal Z=0 plane.
            //
            // The explicit axis locks (X, Y, Z, F) still override this auto-detection.
            const lookingHorizontally = Math.abs(camDir.z) < 0.3;

            if (this.store.activeAxis === 'z' || this.store.activeAxis === 'f') {
                // Explicit vertical/free axis: keep legacy camera-facing plane
                const negCamDir = camDir.clone().negate();
                this.geometryPlane.setFromNormalAndCoplanarPoint(negCamDir, new THREE.Vector3(0, 0, 0));
            } else if (lookingHorizontally) {
                // Auto: camera looking sideways → vertical plane facing the camera
                const horizNormal = new THREE.Vector3(camDir.x, camDir.y, 0);
                if (horizNormal.lengthSq() < 0.001) horizNormal.set(0, 1, 0);
                horizNormal.normalize();
                this.geometryPlane.setFromNormalAndCoplanarPoint(horizNormal, new THREE.Vector3(0, 0, 0));
            } else {
                // Auto: camera looking top-down → horizontal ground plane (Z=0)
                this.geometryPlane.set(new THREE.Vector3(0, 0, 1), 0);
            }

            this.raycaster.ray.intersectPlane(this.geometryPlane, intersectPoint);
            if (intersectPoint) {
                intersectPoint.x = Math.round(intersectPoint.x);
                intersectPoint.y = Math.round(intersectPoint.y);
                if (this.store.activeAxis !== 'z' && this.store.activeAxis !== 'f' && !lookingHorizontally) {
                    intersectPoint.z = 0; // keep floor-snapped when top-down
                } else {
                    intersectPoint.z = Math.round(intersectPoint.z);
                }
                return intersectPoint;
            }
        } else {
            const lastPt = this.drawState.points.length > 0
                ? this.drawState.points[this.drawState.points.length - 1]!
                : this.guideState.startPoint!;

            if (this.store.activeAxis === 'z') {
                // VERTICAL DRAWING (Z-Axis UI Lock mapped to Z-Axis natively)
                const camDir = this.engine.camera.getWorldDirection(new THREE.Vector3()).negate();
                camDir.z = 0;
                if (camDir.lengthSq() < 0.001) camDir.set(0, 1, 0);
                camDir.normalize();

                const vertPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, lastPt);
                const hitV = this.raycaster.ray.intersectPlane(vertPlane, intersectPoint);

                if (hitV) {
                    intersectPoint.x = lastPt.x; // Lock X
                    intersectPoint.y = lastPt.y; // Lock Y
                    intersectPoint.z = Math.round(intersectPoint.z); // Snap Z
                    return intersectPoint;
                }
            } else if (this.drawConstraint === 'yz-y' || this.drawConstraint === 'yz-z') {
                // ── Chord: YZ side-wall plane (normal = X axis) ───────────────────
                const planYZ = new THREE.Plane().setFromNormalAndCoplanarPoint(
                    new THREE.Vector3(1, 0, 0), lastPt
                );
                const hitYZ = this.raycaster.ray.intersectPlane(planYZ, intersectPoint);
                if (hitYZ) {
                    intersectPoint.x = lastPt.x; // Lock X (pinned to YZ wall)
                    if (this.drawConstraint === 'yz-y') {
                        intersectPoint.z = lastPt.z;              // Lock Z → only Y moves
                        intersectPoint.y = Math.round(intersectPoint.y);
                    } else {
                        intersectPoint.y = lastPt.y;              // Lock Y → only Z moves
                        intersectPoint.z = Math.round(intersectPoint.z);
                    }
                    return intersectPoint;
                }
            } else if (this.drawConstraint === 'xz-x' || this.drawConstraint === 'xz-z') {
                // ── Chord: XZ back-wall plane (normal = Y axis) ───────────────────
                const planXZ = new THREE.Plane().setFromNormalAndCoplanarPoint(
                    new THREE.Vector3(0, 1, 0), lastPt
                );
                const hitXZ = this.raycaster.ray.intersectPlane(planXZ, intersectPoint);
                if (hitXZ) {
                    intersectPoint.y = lastPt.y; // Lock Y (pinned to XZ wall)
                    if (this.drawConstraint === 'xz-x') {
                        intersectPoint.z = lastPt.z;              // Lock Z → only X moves
                        intersectPoint.x = Math.round(intersectPoint.x);
                    } else {
                        intersectPoint.x = lastPt.x;              // Lock X → only Z moves
                        intersectPoint.z = Math.round(intersectPoint.z);
                    }
                    return intersectPoint;
                }
            } else if (this.store.activeAxis === 'f') {
                // FREE DRAWING
                const camDir = this.engine.camera.getWorldDirection(new THREE.Vector3()).negate();
                if (Math.abs(camDir.z) > 0.8) {
                    camDir.set(0, 0, Math.sign(camDir.z || 1));
                } else if (Math.abs(camDir.x) > Math.abs(camDir.y)) {
                    camDir.set(Math.sign(camDir.x || 1), 0, 0);
                } else {
                    camDir.set(0, Math.sign(camDir.y || 1), 0);
                }
                const dragPlane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, lastPt);
                this.raycaster.ray.intersectPlane(dragPlane, intersectPoint);

                if (intersectPoint) {
                    intersectPoint.x = Math.round(intersectPoint.x);
                    intersectPoint.y = Math.round(intersectPoint.y);
                    intersectPoint.z = Math.round(intersectPoint.z);
                    return intersectPoint;
                }
            } else {
                // HORIZONTAL DRAWING (X or Y Axis UI Lock)
                this.geometryPlane.set(new THREE.Vector3(0, 0, 1), 0);
                this.geometryPlane.constant = -lastPt.z;
                this.raycaster.ray.intersectPlane(this.geometryPlane, intersectPoint);

                if (intersectPoint) {
                    intersectPoint.z = lastPt.z;
                    intersectPoint.x = Math.round(intersectPoint.x);
                    intersectPoint.y = Math.round(intersectPoint.y);

                    if (this.store.activeAxis === 'x' || this.drawConstraint === 'xy-x') {
                        intersectPoint.y = lastPt.y; // Lock Y axis
                    } else if (this.store.activeAxis === 'y' || this.drawConstraint === 'xy-y') {
                        intersectPoint.x = lastPt.x; // Lock X axis
                    }

                    return intersectPoint;
                }
            }

            // ── Chord plane modes (side-wall YZ and back-wall XZ) ──────────────────
            if (this.drawConstraint === 'yz-y' || this.drawConstraint === 'yz-z') {
                // YZ plane: normal is X axis
                const planYZ = new THREE.Plane().setFromNormalAndCoplanarPoint(
                    new THREE.Vector3(1, 0, 0), lastPt
                );
                const hitYZ2 = this.raycaster.ray.intersectPlane(planYZ, intersectPoint);
                if (hitYZ2) {
                    intersectPoint.x = lastPt.x; // Lock X (on the YZ wall)
                    if (this.drawConstraint === 'yz-y') {
                        intersectPoint.z = lastPt.z;             // Lock Z
                        intersectPoint.y = Math.round(intersectPoint.y);
                    } else {
                        intersectPoint.y = lastPt.y;             // Lock Y
                        intersectPoint.z = Math.round(intersectPoint.z);
                    }
                    return intersectPoint;
                }
            }

            if (this.drawConstraint === 'xz-x' || this.drawConstraint === 'xz-z') {
                // XZ plane: normal is Y axis
                const planXZ = new THREE.Plane().setFromNormalAndCoplanarPoint(
                    new THREE.Vector3(0, 1, 0), lastPt
                );
                const hitXZ2 = this.raycaster.ray.intersectPlane(planXZ, intersectPoint);
                if (hitXZ2) {
                    intersectPoint.y = lastPt.y; // Lock Y (on the XZ wall)
                    if (this.drawConstraint === 'xz-x') {
                        intersectPoint.z = lastPt.z;             // Lock Z
                        intersectPoint.x = Math.round(intersectPoint.x);
                    } else {
                        intersectPoint.x = lastPt.x;             // Lock X
                        intersectPoint.z = Math.round(intersectPoint.z);
                    }
                    return intersectPoint;
                }
            }
        }
        return null;
    }

    /**
     * CONNECT_SNAP_DIST: the radius within which a deliberate click snaps to an
     * existing joint. Only used when placing the FIRST or LAST point of a segment.
     * Value: 0.5 inch — large enough to be comfortable, tight enough that two
     * parallel pipes 0.6" apart will NOT accidentally merge.
     */
    private static readonly CONNECT_SNAP_DIST = 0.5;

    /**
     * MERGE_DIST: used in autoConnectPipes to collapse floating-point drift only.
     * Kept very tight (0.05 inch) so intentional proximity never triggers a merge.
     * Intentional connections are guaranteed exact because snapToNearbyJoint already
     * placed the endpoint at the joint's precise world position.
     */
    private static readonly MERGE_DIST = 0.05;

    /**
     * Toggle the vertical grid that is most perpendicular to the camera's
     * current look direction (projected onto XY).
     * When looking mostly along X → toggle the YZ grid (side wall).
     * When looking mostly along Y → toggle the XZ grid (back wall).
     */
    private toggleVerticalGridByCameraAngle(): void {
        const camDir = this.engine.camera.getWorldDirection(new THREE.Vector3());
        // Project to XY and compare magnitudes
        if (Math.abs(camDir.x) >= Math.abs(camDir.y)) {
            // Camera mostly faces along X → relevant vertical grid is YZ
            if (this.engine.gridVerticalYZ) {
                const newVis = !this.engine.gridVerticalYZ.visible;
                this.engine.gridVerticalYZ.visible = newVis;
                const fine = (this.engine.gridVerticalYZ as any).userData?.fineLayer;
                if (fine) fine.visible = newVis;
            }
        } else {
            // Camera mostly faces along Y → relevant vertical grid is XZ
            if (this.engine.gridVerticalXZ) {
                const newVis = !this.engine.gridVerticalXZ.visible;
                this.engine.gridVerticalXZ.visible = newVis;
                const fine = (this.engine.gridVerticalXZ as any).userData?.fineLayer;
                if (fine) fine.visible = newVis;
            }
        }
    }

    /**
     * Snap `pt` to the nearest existing joint of ANY pipe that is not the one
     * currently being drawn (so mid-segment clicks never accidentally merge into
     * a nearby pipe).
     *
     * MUST only be called for the FIRST click (start point) and for the LAST click
     * (when the user finalises the segment). Intermediate clicks must NOT snap.
     */
    private snapToNearbyJoint(pt: THREE.Vector3): { snapped: THREE.Vector3; wasSnapped: boolean } {
        let closest: THREE.Vector3 | null = null;
        let closestDist = InteractionManager.CONNECT_SNAP_DIST;

        // The pipe currently being drawn (if any) — exclude its own joints
        const currentPipe = this.drawState.activePipe;

        this.drawState.allPipes.forEach(group => {
            // Skip the active (in-progress) pipe to avoid self-snap
            if (group === currentPipe) return;

            group.children.forEach(child => {
                if (child.userData?.type !== 'vertex' || child instanceof THREE.Points) return;
                const worldPos = new THREE.Vector3();
                child.getWorldPosition(worldPos);
                const d = pt.distanceTo(worldPos);
                if (d < closestDist) {
                    closestDist = d;
                    closest = worldPos;
                }
            });
        });

        if (closest) return { snapped: (closest as THREE.Vector3).clone(), wasSnapped: true };
        return { snapped: pt.clone(), wasSnapped: false };
    }

    private finalizeCurrentPipe() {
        if (this.drawState.points.length >= 2 && this.drawState.activePipe) {
            this.drawState.allPipes.push(this.drawState.activePipe);
        }

        if (this.drawState.ghostPipe) {
            this.engine.scene.remove(this.drawState.ghostPipe);
            this.drawState.ghostPipe.geometry.dispose();
            this.drawState.ghostPipe = null;
        }

        if (this.drawState.tempMarker) {
            this.engine.scene.remove(this.drawState.tempMarker);
            this.drawState.tempMarker.geometry.dispose();
            this.drawState.tempMarker = null;
        }

        this.drawState.points = [];
        this.drawState.activePipe = null;

        this.autoConnectPipes(); // Automatically construct duct joints based on intersecting routes

        // Restore grid colors now that the segment is committed
        this.engine.highlightActiveGrid(null);

        this.store.statusText = 'Status: Pipe network placed. Draw a new segment.';
        if (this.stateManager) this.stateManager.saveState();
    }

    private autoConnectPipes() {
        this.drawState.allPipes = resolveTopology(
            this.drawState.allPipes,
            this.engine,
            InteractionManager.MERGE_DIST,
            this.engine.transformControl
        );
    }

    private onContextMenu(e: MouseEvent) {
        e.preventDefault();
        if (this.store.appMode === 'select' && this.selectedElements.length > 0) {
            const hasStructure = this.selectedElements.some(el => el.object && el.object.userData && (el.object.userData.isStructure || el.object.userData.type === 'guide'));
            if (hasStructure) {
                if (this.store.isEditMode && this.store.subSelectionMode === 'face' && this.activeFaceIndices.length > 0) {
                    this.store.contextMenuTarget = 'structure-face';
                } else {
                    this.store.contextMenuTarget = 'structure';
                }
            } else {
                this.store.contextMenuTarget = 'pipe';
            }
            this.store.contextMenuActive = true;
            this.store.contextMenuPosition = { x: e.clientX, y: e.clientY };
            this.store.tooltipVisible = false;
        }
    }

    private onPointerDown(event: PointerEvent) {
        if ((event.target as HTMLElement).closest('.excalidraw-toolbar') || (event.target as HTMLElement).closest('.excalidraw-panel') || (event.target as HTMLElement).closest('#context-menu')) {
            return;
        }

        if (this.store.contextMenuActive && event.button !== 2) {
            this.store.contextMenuActive = false;
        }

        if (this.store.appMode === 'guide') {
            if (event.button !== 0) {
                if (event.button === 2 && this.guideState.startPoint) {
                    this.guideState.startPoint = null;
                    if (this.guideState.ghostLine) this.guideState.ghostLine.visible = false;
                    this.store.lengthBuffer = '';
                    this.store.statusText = "Status: Guide generation cancelled.";
                }
                return;
            }

            if (this.store.lengthBuffer.length > 0) {
                this.store.statusText = "Status: Hit enter to confirm guide measurement";
                return;
            }

            const intersectPoint = this.getIntersectPoint(event);
            if (!intersectPoint) return;

            if (!this.guideState.startPoint) {
                this.guideState.startPoint = intersectPoint.clone();
                this.store.statusText = "Status: Guide anchored. Pull to measure offset, type distance, or click to place.";
            } else {
                const newGuide = this.buildInfiniteLine(this.lastIntersectPoint!.clone(), this.store.activeAxis);
                this.engine.scene.add(newGuide);
                this.guideState.activeLines.push(newGuide);

                this.guideState.startPoint = null;
                this.store.lengthBuffer = '';
                this.store.statusText = "Status: Guide Placed. Click to start a new guide.";
            }
            return;
        }

        if (this.store.appMode === 'draw') {
            if (event.button === 2) {
                this.finalizeCurrentPipe();
                return;
            }

            if (event.button !== 0) return;

            // Prefer the snap-resolved point from the last pointer move.
            // getIntersectPoint recomputes from the click event with no snap logic,
            // which would give a slightly different position and break autoConnectPipes.
            const pt = this.lastIntersectPoint?.clone() ?? this.getIntersectPoint(event);
            if (!pt) return;

            if (this.drawState.points.length === 0) {
                // ── FIRST click: snap start point to a nearby joint ─────────────────
                // This is the only moment an intermediate-less segment start should
                // connect to an existing pipe. snapToNearbyJoint is SAFE here because
                // there is no active pipe being drawn yet.
                const { snapped, wasSnapped } = this.snapToNearbyJoint(pt);
                const startPt = wasSnapped ? snapped : pt;
                this.drawState.tempMarker = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 16), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
                this.drawState.tempMarker.position.copy(startPt);
                this.engine.scene.add(this.drawState.tempMarker);
                this.drawState.points.push(startPt);
                this.lastIntersectPoint = startPt.clone();
                this.store.statusText = wasSnapped
                    ? `Status: Snapped to joint (${startPt.x.toFixed(1)}, ${startPt.y.toFixed(1)}, ${startPt.z.toFixed(1)}). Drag to continue.`
                    : `Status: Point set. Dragging. Right-Click to finish.`;
            } else {
                const lastPt = this.drawState.points[this.drawState.points.length - 1];
                // ── Intermediate clicks: snap to nearby joints so the user can land
                // on an existing junction intentionally, but NOT to mid-segment points.
                // snapToNearbyJoint excludes the active pipe so a parallel pipe drawn
                // 0.4" away will NOT be merged — only an exact joint within 0.5" snaps.
                const { snapped: snapPt, wasSnapped } = this.snapToNearbyJoint(pt);
                const finalPt = wasSnapped ? snapPt : pt;
                if (lastPt!.distanceTo(finalPt) < 0.1) return;

                this.drawState.points.push(finalPt);
                this.lastIntersectPoint = finalPt.clone();
                if (wasSnapped) {
                    this.store.statusText = `Status: Snapped to joint (${finalPt.x.toFixed(1)}, ${finalPt.y.toFixed(1)}, ${finalPt.z.toFixed(1)}).`;
                }

                // Generate straight pipe mesh
                if (this.drawState.activePipe) {
                    this.engine.scene.remove(this.drawState.activePipe);
                    // dispose meshes...
                }

                this.drawState.activePipe = createStraightPipeMesh(
                    this.drawState.points,
                    this.store.currentPipeColor,
                    this.store.currentPipeRadius
                );
                this.engine.scene.add(this.drawState.activePipe);
            }
        } else if (this.store.appMode === 'select') {
            if (this.engine.transformControl.dragging) {
                return;
            }

            this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
            this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
            this.raycaster.setFromCamera(this.mouse, this.engine.camera);

            const selectableMeshes: THREE.Object3D[] = [...this.guideState.activeLines, ...this.buildStructures];
            this.drawState.allPipes.forEach(p => selectableMeshes.push(...p.children));

            const intersects = this.raycaster.intersectObjects(selectableMeshes, true);

            if (event.button === 2) {
                if (intersects.length > 0) {
                    let hitObj = intersects[0]!.object as THREE.Mesh;
                    if (hitObj.userData.isStructureVertices || hitObj.userData.isStructureEdges) {
                        hitObj = hitObj.parent as THREE.Mesh;
                    }
                    if (hitObj.userData.isStructure || hitObj.userData.type === 'guide') {
                        this.selectedElements = [{
                            type: hitObj.userData.type === 'guide' ? 'guide' : 'structure',
                            object: hitObj
                        }];
                        this.engine.transformControl.attach(hitObj);
                    } else {
                        // ...
                        let targetGroup: THREE.Group = hitObj.parent as THREE.Group;
                        {
                            let cursor: THREE.Object3D | null = hitObj;
                            while (cursor) {
                                if (cursor instanceof THREE.Group && this.drawState.allPipes.includes(cursor as THREE.Group)) {
                                    targetGroup = cursor;
                                    break;
                                }
                                cursor = cursor.parent;
                            }
                        }

                        if (!this.selectedElements.some(e => 'pipeGroup' in e && e.pipeGroup === targetGroup)) {
                            this.selectedElements = [];
                            targetGroup.children.forEach(child => {
                                if (child.userData?.type && !child.userData?.isWireframeVisual) {
                                    this.selectedElements.push({
                                        pipeGroup: targetGroup,
                                        type: child.userData.type,
                                        index: child.userData.index,
                                        startIndex: child.userData.startIndex,
                                        endIndex: child.userData.endIndex,
                                    });
                                }
                            });
                        }
                        this.engine.transformControl.attach(targetGroup);
                        this.updateSelectionState();
                    }
                }
                if (this.selectedElements.length > 0) {
                    this.store.contextMenuActive = true;
                    this.store.contextMenuPosition = { x: event.clientX, y: event.clientY };
                }
                return;
            }

            if (event.button !== 0) return;

            const now = Date.now();
            if (now - this.lastClickTime < 300) {
                this.clickCount = Math.min(this.clickCount + 1, 3); // cap at triple-click
            } else {
                this.clickCount = 1;
            }
            this.lastClickTime = now;

            const isDoubleClick = this.clickCount === 2;
            const isTripleClick = this.clickCount === 3;
            // Reset after triple so a 4th click behaves like a fresh single-click
            if (isTripleClick) this.clickCount = 0;


            if (intersects.length > 0) {
                let hitObj = intersects[0]!.object as THREE.Mesh;
                if (hitObj.userData.isStructureVertices || hitObj.userData.isStructureEdges) {
                    hitObj = hitObj.parent as THREE.Mesh;
                }

                if (hitObj.userData.isStructure || hitObj.userData.type === 'guide') {
                    if (!event.shiftKey) {
                        this.selectedElements = [];
                        this.engine.transformControl.detach();
                        this.engine.transformControl.showX = true;
                        this.engine.transformControl.showY = true;
                        this.engine.transformControl.showZ = true;
                        this.engine.transformControl.setSpace('world');

                        if (this.activeFaceGizmo && this.activeFaceGizmo.parent) {
                            this.engine.scene.remove(this.activeFaceGizmo);
                            this.activeFaceGizmo = null;
                        }
                    }

                    if (isDoubleClick) {
                        this.store.setAppMode('select');
                        this.store.isEditMode = true; // Double click on structure toggles Edit Mode
                    }

                    if (this.store.isEditMode && hitObj.userData.isStructure) {
                        const localHitPoint = hitObj.worldToLocal(intersects[0].point.clone());
                        const posAttr = hitObj.geometry.getAttribute('position');
                        const normAttr = hitObj.geometry.getAttribute('normal');

                        let face = intersects[0].face;
                        // If we clicked on an edge or vertex visual, we might not get a face.
                        // Let's find the closest face normal.
                        let normal = new THREE.Vector3(0, 0, 1);
                        if (face) {
                            normal = face.normal.clone();
                        } else {
                            // Find closest vertex to infer normal from its average normal, or just skip face mode
                            // It's acceptable to just pick the closest vertex normal
                            let closestIdx = -1;
                            let minDistSq = Infinity;
                            for (let i = 0; i < posAttr.count; i++) {
                                const p = new THREE.Vector3().fromBufferAttribute(posAttr, i);
                                const distSq = p.distanceToSquared(localHitPoint);
                                if (distSq < minDistSq) {
                                    minDistSq = distSq;
                                    closestIdx = i;
                                }
                            }
                            if (closestIdx !== -1) {
                                normal = new THREE.Vector3().fromBufferAttribute(normAttr, closestIdx);
                            }
                        }

                        this.activeFaceIndices = [];
                        let centerPos = new THREE.Vector3();
                        let gizmoNormal = new THREE.Vector3(0, 0, 1);

                        if (this.store.subSelectionMode === 'face') {
                            // Find all vertices sharing this normal
                            for (let i = 0; i < normAttr.count; i++) {
                                const vNorm = new THREE.Vector3().fromBufferAttribute(normAttr, i);
                                if (vNorm.distanceToSquared(normal) < 0.01) {
                                    this.activeFaceIndices.push(i);
                                    const p = new THREE.Vector3().fromBufferAttribute(posAttr, i);
                                    centerPos.add(p);
                                }
                            }
                            gizmoNormal = normal;
                        } else if (this.store.subSelectionMode === 'vertex') {
                            // Find closest vertex in the mesh
                            let closestIdx = -1;
                            let minDistSq = Infinity;
                            for (let i = 0; i < posAttr.count; i++) {
                                const p = new THREE.Vector3().fromBufferAttribute(posAttr, i);
                                const distSq = p.distanceToSquared(localHitPoint);
                                if (distSq < minDistSq) {
                                    minDistSq = distSq;
                                    closestIdx = i;
                                }
                            }
                            if (closestIdx !== -1) {
                                const closestPoint = new THREE.Vector3().fromBufferAttribute(posAttr, closestIdx);
                                // A vertex in a BoxGeometry is typically duplicated. Select all duplicates.
                                for (let i = 0; i < posAttr.count; i++) {
                                    const p = new THREE.Vector3().fromBufferAttribute(posAttr, i);
                                    if (p.distanceToSquared(closestPoint) < 0.001) {
                                        this.activeFaceIndices.push(i);
                                        centerPos.add(p);
                                    }
                                }
                            }
                        } else if (this.store.subSelectionMode === 'edge') {
                            // Find closest edge on the hit face or all faces
                            let bestEdge = [-1, -1];
                            let minDistToEdgeSq = Infinity;

                            const indexAttr = hitObj.geometry.getIndex();
                            const trianglesCount = face ? 1 : (indexAttr ? indexAttr.count / 3 : posAttr.count / 3);

                            for (let t = 0; t < trianglesCount; t++) {
                                const indices = face ? [face.a, face.b, face.c] :
                                    (indexAttr ? [indexAttr.getX(t * 3), indexAttr.getX(t * 3 + 1), indexAttr.getX(t * 3 + 2)] : [t * 3, t * 3 + 1, t * 3 + 2]);

                                for (let i = 0; i < 3; i++) {
                                    const aIdx = indices[i];
                                    const bIdx = indices[(i + 1) % 3];
                                    const a = new THREE.Vector3().fromBufferAttribute(posAttr, aIdx);
                                    const b = new THREE.Vector3().fromBufferAttribute(posAttr, bIdx);

                                    const line = new THREE.Line3(a, b);
                                    const closestOnLine = new THREE.Vector3();
                                    line.closestPointToPoint(localHitPoint, true, closestOnLine);
                                    const distSq = closestOnLine.distanceToSquared(localHitPoint);
                                    if (distSq < minDistToEdgeSq) {
                                        minDistToEdgeSq = distSq;
                                        bestEdge = [aIdx, bIdx];
                                    }
                                }
                            }
                            if (bestEdge[0] !== -1) {
                                const pA = new THREE.Vector3().fromBufferAttribute(posAttr, bestEdge[0]);
                                const pB = new THREE.Vector3().fromBufferAttribute(posAttr, bestEdge[1]);
                                // Find all duplicates of these two vertices
                                for (let i = 0; i < posAttr.count; i++) {
                                    const p = new THREE.Vector3().fromBufferAttribute(posAttr, i);
                                    if (p.distanceToSquared(pA) < 0.001 || p.distanceToSquared(pB) < 0.001) {
                                        if (!this.activeFaceIndices.includes(i)) {
                                            this.activeFaceIndices.push(i);
                                            centerPos.add(p);
                                        }
                                    }
                                }
                            }
                        }

                        if (this.activeFaceIndices.length > 0) {
                            centerPos.divideScalar(this.activeFaceIndices.length);

                            if (!this.activeFaceGizmo) {
                                this.activeFaceGizmo = new THREE.Mesh(
                                    new THREE.BoxGeometry(0.1, 0.1, 0.1),
                                    new THREE.MeshBasicMaterial({ color: 0xffff00, visible: false })
                                );
                            }
                            this.engine.scene.add(this.activeFaceGizmo);

                            this.activeFaceGizmo.position.copy(centerPos);
                            this.activeFaceGizmo.position.applyMatrix4(hitObj.matrixWorld); // move to world space
                            this.activeFaceGizmo.quaternion.copy(hitObj.quaternion);

                            this.selectedElements.push({
                                type: 'structure', // Reused so transformControl connects to gizmo
                                object: hitObj
                            });

                            this.engine.transformControl.attach(this.activeFaceGizmo);

                            if (this.store.subSelectionMode === 'face') {
                                this.engine.transformControl.showX = Math.abs(gizmoNormal.x) > 0.9;
                                this.engine.transformControl.showY = Math.abs(gizmoNormal.y) > 0.9;
                                this.engine.transformControl.showZ = Math.abs(gizmoNormal.z) > 0.9;
                            } else {
                                this.engine.transformControl.showX = true;
                                this.engine.transformControl.showY = true;
                                this.engine.transformControl.showZ = true;
                            }

                            this.engine.transformControl.setSpace('local');

                            if (this.store.subSelectionMode === 'face') {
                                this.store.statusText = `Status: Edit Mode — face selected. Drag the arrow to pull/extrude.`;
                            } else {
                                this.store.statusText = `Status: Edit Mode — ${this.store.subSelectionMode} selected. Drag the axes to translate.`;
                            }

                            const box = new THREE.Box3().setFromObject(this.activeFaceGizmo);
                            const centre = new THREE.Vector3();
                            box.getCenter(centre);
                            this.engine.pivotTo(centre);
                        }
                    } else {
                        // Object Selection Logic
                        this.store.isEditMode = false;
                        this.selectedElements.push({
                            type: hitObj.userData.type === 'guide' ? 'guide' : 'structure',
                            object: hitObj
                        });
                        this.engine.transformControl.attach(hitObj);
                        this.engine.transformControl.showX = true;
                        this.engine.transformControl.showY = true;
                        this.engine.transformControl.showZ = true;
                        this.engine.transformControl.setSpace('world');

                        this.store.statusText = hitObj.userData.isStructure ? 'Status: Object Mode — Box selected.' : 'Status: Guide selected.';
                        const box = new THREE.Box3().setFromObject(hitObj);
                        const centre = new THREE.Vector3();
                        box.getCenter(centre);
                        this.engine.pivotTo(centre);
                    }
                    this.updateSelectionState();
                    return;
                }

                if (!event.shiftKey) {
                    this.selectedElements = [];
                    this.engine.transformControl.detach();
                }

                // Walk up the scene hierarchy from the hit object until we land on
                // the pipe group (i.e. a Group registered in allPipes).
                let targetGroup: THREE.Group = hitObj.parent as THREE.Group;
                {
                    let cursor: THREE.Object3D | null = hitObj;
                    while (cursor) {
                        if (cursor instanceof THREE.Group && this.drawState.allPipes.includes(cursor as THREE.Group)) {
                            targetGroup = cursor;
                            break;
                        }
                        cursor = cursor.parent;
                    }
                }

                // ── Helper: resolve a wireframe visual hit to its real sibling ──────────────
                // In wireframe mode the solid meshes are hidden so the raycast can only hit
                // wireframe tube meshes / Points dots. Resolve to the real (non-wireframe)
                // sibling in the same group so selection data is always based on real elements.
                const resolveWireframeHit = (el: THREE.Object3D | null): { resolved: THREE.Object3D | null; gizmoTarget: THREE.Object3D | null } => {
                    if (!el?.userData?.isWireframeVisual || !this.isWireframeMode) {
                        return { resolved: el, gizmoTarget: null };
                    }
                    const data = el.userData;
                    const real = targetGroup.children.find(c =>
                        c.userData?.type === data.type &&
                        !c.userData?.isWireframeVisual &&
                        (data.type === 'vertex'
                            ? c.userData.index === data.index
                            : c.userData.startIndex === data.startIndex && c.userData.endIndex === data.endIndex)
                    ) ?? null;
                    return { resolved: real ?? el, gizmoTarget: el }; // gizmo on the visible wireframe visual
                };

                // ── Helper: pick the joint/segment directly under the cursor ─────────────
                const selectSubElement = () => {
                    let subEl: THREE.Object3D | null = hitObj;
                    while (subEl && subEl.parent !== targetGroup) subEl = subEl.parent;
                    const { resolved, gizmoTarget } = resolveWireframeHit(subEl);
                    subEl = resolved;

                    if (subEl && (subEl.userData?.type === 'vertex' || subEl.userData?.type === 'edge') && !subEl.userData?.isWireframeVisual) {
                        const entry = {
                            pipeGroup: targetGroup,
                            type: subEl.userData.type,
                            index: subEl.userData.index,
                            startIndex: subEl.userData.startIndex,
                            endIndex: subEl.userData.endIndex,
                            object: subEl instanceof THREE.Mesh || subEl instanceof THREE.Points ? subEl : undefined,
                        };

                        if (event.shiftKey) {
                            // Shift: accumulate — skip if identical element already in selection
                            const alreadyIn = this.selectedElements.some(el =>
                                el.pipeGroup === targetGroup &&
                                el.type === entry.type &&
                                el.index === entry.index &&
                                el.startIndex === entry.startIndex &&
                                el.endIndex === entry.endIndex
                            );
                            if (!alreadyIn) this.selectedElements.push(entry);
                            // Gizmo cannot meaningfully attach to multiple sub-elements
                            this.engine.transformControl.detach();
                            this.store.statusText = `Status: Edit Mode — ${this.selectedElements.length} element(s) selected.`;
                        } else {
                            this.selectedElements = [entry];
                            const attachTarget = gizmoTarget ?? (subEl instanceof THREE.Mesh || subEl instanceof THREE.Points ? subEl : targetGroup);
                            this.engine.transformControl.attach(attachTarget);
                            this.store.statusText = `Status: Edit Mode — ${subEl.userData.type === 'vertex' ? `Joint #${subEl.userData.index}` : `Segment ${subEl.userData.startIndex}→${subEl.userData.endIndex}`} selected.`;
                            const subBox = new THREE.Box3().setFromObject(attachTarget);
                            const subCentre = new THREE.Vector3();
                            subBox.getCenter(subCentre);
                            this.engine.pivotTo(subCentre);
                        }
                    } else {
                        // Fallback: unrecognised geometry → select whole group
                        targetGroup.children.forEach(child => {
                            if (child.userData?.type && !child.userData?.isWireframeVisual) {
                                this.selectedElements.push({ pipeGroup: targetGroup, type: child.userData.type, index: child.userData.index, startIndex: child.userData.startIndex, endIndex: child.userData.endIndex });
                            }
                        });
                        this.engine.transformControl.attach(targetGroup);
                        this.store.statusText = 'Status: Edit Mode — Object selected (click a sub-element).';
                    }
                };

                // ── Helper: select the whole pipe group ──────────────────────────────────
                const selectWholeGroup = () => {
                    targetGroup.children.forEach(child => {
                        if (child.userData?.type && !child.userData?.isWireframeVisual) {
                            this.selectedElements.push({ pipeGroup: targetGroup, type: child.userData.type, index: child.userData.index, startIndex: child.userData.startIndex, endIndex: child.userData.endIndex });
                        }
                    });
                    this.engine.transformControl.attach(targetGroup);
                    this.store.statusText = 'Status: Object Mode — Pipe selected.';
                };

                // Click dispatch (works in both Solid and Wireframe render modes):
                //  • Single-click  → select whole pipe group (Object Mode)
                //  • Double-click  → enter Edit Mode, select the exact joint or segment under cursor
                //  • Triple-click  → from a segment, promote to the closest joint (vertex) to the hit point

                // ── Helper: select closest vertex to the ray-hit point (for triple-click) ─
                const selectClosestVertex = (hitPoint: THREE.Vector3) => {
                    // Collect all vertex children of the group (skip wireframe visuals)
                    const vertices = targetGroup.children.filter(c =>
                        c.userData?.type === 'vertex' && !c.userData?.isWireframeVisual
                    );
                    if (vertices.length === 0) { selectSubElement(); return; }

                    // Find the vertex whose world position is closest to the ray-hit point
                    let closest: THREE.Object3D | null = null;
                    let closestDist = Infinity;
                    const vWorld = new THREE.Vector3();
                    vertices.forEach(v => {
                        v.getWorldPosition(vWorld);
                        const d = vWorld.distanceTo(hitPoint);
                        if (d < closestDist) { closestDist = d; closest = v; }
                    });

                    if (!closest) { selectSubElement(); return; }
                    const v = closest as THREE.Object3D;
                    const entry = {
                        pipeGroup: targetGroup,
                        type: 'vertex' as const,
                        index: v.userData.index,
                        startIndex: undefined as number | undefined,
                        endIndex: undefined as number | undefined,
                        object: v instanceof THREE.Mesh || v instanceof THREE.Points ? v : undefined,
                    };

                    if (event.shiftKey) {
                        // Shift: accumulate — skip if already selected
                        const alreadyIn = this.selectedElements.some(el =>
                            el.pipeGroup === targetGroup &&
                            el.type === 'vertex' &&
                            el.index === v.userData.index
                        );
                        if (!alreadyIn) this.selectedElements.push(entry);
                        this.engine.transformControl.detach();
                        this.store.statusText = `Status: Edit Mode — ${this.selectedElements.length} element(s) selected.`;
                    } else {
                        this.selectedElements = [entry];
                        this.engine.transformControl.attach(v instanceof THREE.Mesh || v instanceof THREE.Points ? v : targetGroup);
                        this.store.statusText = `Status: Edit Mode — Joint #${v.userData.index} selected (triple-click).`;
                        const vBox = new THREE.Box3().setFromObject(v);
                        const vCentre = new THREE.Vector3();
                        vBox.getCenter(vCentre);
                        this.engine.pivotTo(vCentre);
                    }
                };

                if (isTripleClick) {
                    // Triple-click: enter Edit Mode, pick the closest joint to the hit point
                    this.store.isEditMode = true;
                    this.selectedElements = [];
                    this.engine.transformControl.detach();
                    const hitPoint = intersects[0]!.point.clone();
                    selectClosestVertex(hitPoint);
                } else if (isDoubleClick) {
                    // Double-click: enter Edit Mode, select the exact sub-element under cursor
                    this.store.isEditMode = true;
                    this.selectedElements = [];
                    this.engine.transformControl.detach();
                    selectSubElement();
                } else {
                    // Single-click: select whole group (Object Mode)
                    if (!this.store.isEditMode) {
                        selectWholeGroup();
                    } else {
                        // Already in Edit Mode — single-click picks the sub-element
                        selectSubElement();
                    }
                }

                this.updateSelectionState();

                // Pivot orbit to the selected group's world centre so swipe orbits it
                {
                    const box = new THREE.Box3().setFromObject(targetGroup);
                    const centre = new THREE.Vector3();
                    box.getCenter(centre);
                    this.engine.pivotTo(centre);
                }
            } else if (!this.justDraggedGizmo) {
                if (!event.shiftKey) {
                    this.selectedElements = [];
                    this.engine.transformControl.detach();
                    this.engine.transformControl.showX = true;
                    this.engine.transformControl.showY = true;
                    this.engine.transformControl.showZ = true;
                    this.engine.transformControl.setSpace('world');
                    if (this.activeFaceGizmo && this.activeFaceGizmo.parent) {
                        this.engine.scene.remove(this.activeFaceGizmo);
                        this.activeFaceGizmo = null;
                    }
                    this.store.statusText = "Status: Selection cleared.";
                    this.updateSelectionState();
                }

                this.isBoxSelecting = true;
                this.boxStartPos.set(event.clientX, event.clientY);
                if (this.selectionBoxEl) {
                    this.selectionBoxEl.style.display = 'block';
                    this.selectionBoxEl.style.left = this.boxStartPos.x + 'px';
                    this.selectionBoxEl.style.top = this.boxStartPos.y + 'px';
                    this.selectionBoxEl.style.width = '0px';
                    this.selectionBoxEl.style.height = '0px';
                }
                this.updateSelectionState();
            }
        }
    }

    private onPointerMove(event: PointerEvent) {
        if (this.isBoxSelecting && this.selectionBoxEl) {
            const width = Math.abs(event.clientX - this.boxStartPos.x);
            const height = Math.abs(event.clientY - this.boxStartPos.y);
            const left = Math.min(event.clientX, this.boxStartPos.x);
            const top = Math.min(event.clientY, this.boxStartPos.y);

            this.selectionBoxEl.style.left = left + 'px';
            this.selectionBoxEl.style.top = top + 'px';
            this.selectionBoxEl.style.width = width + 'px';
            this.selectionBoxEl.style.height = height + 'px';
            return;
        }

        if (this.store.appMode === 'draw') {
            let pt = this.getIntersectPoint(event);
            if (!pt) return;

            // ── Screen-space snap to existing joints ─────────────────────────────────
            // Project every joint to pixel space so elevated (non-zero Z) joints snap
            // just as reliably as ground-level ones. A pure world-distance check fails
            // when the projected plane and the joint are on different elevations.
            const SNAP_PX = 28; // pixels
            let closestScreenDist = SNAP_PX;
            let closestPt: THREE.Vector3 | null = null;

            const halfW = this.engine.renderer.domElement.clientWidth / 2;
            const halfH = this.engine.renderer.domElement.clientHeight / 2;
            const proj = new THREE.Vector3();

            this.drawState.allPipes.forEach(p => {
                p.children.forEach(c => {
                    // Skip wireframe Points children — their local position is (0,0,0)
                    // and they would always snap to scene origin incorrectly.
                    if (c.userData.type !== 'vertex' || c instanceof THREE.Points) return;

                    // Use WORLD position so groups moved via TransformControls still snap correctly
                    const worldPos = new THREE.Vector3();
                    c.getWorldPosition(worldPos);

                    proj.copy(worldPos).project(this.engine.camera);
                    const sx = (proj.x + 1) * halfW;
                    const sy = (-proj.y + 1) * halfH;
                    const dx = sx - event.clientX;
                    const dy = sy - event.clientY;
                    const screenDist = Math.sqrt(dx * dx + dy * dy);
                    if (screenDist < closestScreenDist) {
                        closestScreenDist = screenDist;
                        closestPt = worldPos; // already cloned via getWorldPosition
                    }
                });
            });

            if (closestPt) {
                pt = closestPt;
                this.store.statusText = `Status: Snapped to joint (${(closestPt as THREE.Vector3).x.toFixed(1)}, ${(closestPt as THREE.Vector3).y.toFixed(1)}, ${(closestPt as THREE.Vector3).z.toFixed(1)})`;
            }

            this.lastIntersectPoint = pt.clone();

            if (this.drawState.points.length > 0) {
                const lastPt = this.drawState.points[this.drawState.points.length - 1];
                if (lastPt!.distanceTo(pt) < 0.1) {
                    if (this.drawState.ghostPipe) this.drawState.ghostPipe.visible = false;
                    return;
                }

                if (!this.drawState.ghostPipe) {
                    const ghostGeo = new THREE.TubeGeometry(new THREE.LineCurve3(lastPt!, pt), 4, 0.0125, 8, false);
                    const ghostMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.6 });
                    this.drawState.ghostPipe = new THREE.Mesh(ghostGeo, ghostMat);
                    this.engine.scene.add(this.drawState.ghostPipe);
                } else {
                    this.drawState.ghostPipe.visible = true;
                    if (lastPt!.distanceTo(pt) > 0.01) {
                        this.drawState.ghostPipe.geometry.dispose();
                        this.drawState.ghostPipe.geometry = new THREE.TubeGeometry(new THREE.LineCurve3(lastPt!, pt), 4, 0.0125, 8, false);
                    }
                }
            }
            return;
        }

        if (!this.isBoxSelecting && (this.store.appMode === 'select' || (this.store.appMode === 'draw' && this.drawState.points.length === 0))) {
            this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
            this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
            this.raycaster.setFromCamera(this.mouse, this.engine.camera);

            const selectableMeshes: THREE.Object3D[] = [...this.guideState.activeLines, ...this.buildStructures];
            this.drawState.allPipes.forEach(g => selectableMeshes.push(...g.children));
            const intersects = this.raycaster.intersectObjects(selectableMeshes, true);

            if (intersects.length > 0 && !this.store.contextMenuActive) {
                const hitObj = intersects[0]!.object as THREE.Mesh;
                const ud = hitObj.userData;
                if (ud && ud.type) {
                    this.store.tooltipVisible = true;
                    this.store.tooltipPosition = { x: event.clientX + 15, y: event.clientY + 15 };
                    if (ud.type === 'guide') {
                        this.store.tooltipText = `Guide Line\nAxis: ${ud.axis}`;
                    } else if (ud.isStructure) {
                        this.store.tooltipText = `Structure\nType: Floor/Wall`;
                    } else {
                        let sysName = "Custom"; // Could resolve name from pipeline colors mapping if we wanted
                        const rad = (hitObj.parent as any).pipeRadius || this.store.currentPipeRadius;
                        if (ud.type === 'edge') {
                            this.store.tooltipText = `System: ${sysName}\nSize: ${rad * 2}"\nLength: ${ud.distance.toFixed(2)}"`;
                        } else if (ud.type === 'vertex') {
                            const pos = hitObj.position;
                            this.store.tooltipText = `System: ${sysName}\nNode Elev:\nX: ${pos.x.toFixed(2)}\nY: ${pos.y.toFixed(2)}\nZ: ${pos.z.toFixed(2)}\nFitting: ${ud.fitting || 'joint'}`;
                        }
                    }
                }
            } else {
                this.store.tooltipVisible = false;
            }
        }

        if (this.store.appMode === 'guide') {
            const pt = this.getIntersectPoint(event);
            if (!pt) return;
            this.lastIntersectPoint = pt.clone();

            let finalPt = pt.clone();

            if (!this.guideState.startPoint) {
                if (this.guideState.ghostLine) {
                    this.engine.scene.remove(this.guideState.ghostLine);
                    this.guideState.ghostLine.geometry.dispose();
                }
                this.guideState.ghostLine = this.buildInfiniteLine(finalPt, this.store.activeAxis);
                this.engine.scene.add(this.guideState.ghostLine);
            } else {
                if (this.store.lengthBuffer.length > 0) {
                    const val = parseFloat(this.store.lengthBuffer);
                    if (!isNaN(val)) {
                        const dir = new THREE.Vector3().copy(pt).sub(this.guideState.startPoint);
                        finalPt.copy(this.guideState.startPoint);
                        if (this.store.activeAxis === 'x') {
                            finalPt.x += (Math.sign(dir.x) || 1) * val;
                        } else if (this.store.activeAxis === 'y') {
                            finalPt.y += (Math.sign(dir.y) || 1) * val;
                        } else if (this.store.activeAxis === 'z') {
                            finalPt.z += (Math.sign(dir.z) || 1) * val;
                        }
                    }
                } else {
                    if (this.store.activeAxis === 'x') { finalPt.y = this.guideState.startPoint.y; finalPt.z = this.guideState.startPoint.z; }
                    if (this.store.activeAxis === 'y') { finalPt.x = this.guideState.startPoint.x; finalPt.z = this.guideState.startPoint.z; }
                    if (this.store.activeAxis === 'z') { finalPt.x = this.guideState.startPoint.x; finalPt.y = this.guideState.startPoint.y; }
                }

                if (this.guideState.ghostLine) {
                    this.engine.scene.remove(this.guideState.ghostLine);
                    this.guideState.ghostLine.geometry.dispose();
                }
                this.guideState.ghostLine = this.buildInfiniteLine(finalPt, this.store.activeAxis);
                this.engine.scene.add(this.guideState.ghostLine);

                const dist = (this.store.activeAxis === 'x') ? Math.abs(finalPt.x - this.guideState.startPoint.x)
                    : (this.store.activeAxis === 'y') ? Math.abs(finalPt.y - this.guideState.startPoint.y)
                        : Math.abs(finalPt.z - this.guideState.startPoint.z);

                this.store.lengthBuffer = dist.toFixed(2);
                this.lastIntersectPoint = finalPt.clone();
            }
            return;
        }

        if (this.store.appMode !== 'draw' || this.drawState.points.length === 0) return;

        const pt = this.getIntersectPoint(event);
        if (!pt) return;

        this.lastIntersectPoint = pt.clone();

        const lastPt = this.drawState.points[this.drawState.points.length - 1];
        if (lastPt!.distanceTo(pt) < 0.1) {
            if (this.drawState.ghostPipe) this.drawState.ghostPipe.visible = false;
            return;
        }

        if (!this.drawState.ghostPipe) {
            const ghostGeo = new THREE.TubeGeometry(new THREE.LineCurve3(lastPt!, pt), 4, 0.0125, 8, false);
            const ghostMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.6 });
            this.drawState.ghostPipe = new THREE.Mesh(ghostGeo, ghostMat);
            this.engine.scene.add(this.drawState.ghostPipe);
        } else {
            this.drawState.ghostPipe.visible = true;
            if (lastPt!.distanceTo(pt) > 0.01) {
                this.drawState.ghostPipe.geometry.dispose();
                this.drawState.ghostPipe.geometry = new THREE.TubeGeometry(new THREE.LineCurve3(lastPt!, pt), 4, 0.0125, 8, false);
            }
        }
    }

    private onPointerUp(event: PointerEvent) {
        if (this.store.appMode === 'select' && this.isBoxSelecting) {
            this.isBoxSelecting = false;
            if (this.selectionBoxEl) {
                this.selectionBoxEl.style.display = 'none';
            }

            const minX = Math.min(this.boxStartPos.x, event.clientX);
            const maxX = Math.max(this.boxStartPos.x, event.clientX);
            const minY = Math.min(this.boxStartPos.y, event.clientY);
            const maxY = Math.max(this.boxStartPos.y, event.clientY);

            if (maxX - minX < 5 || maxY - minY < 5) return;

            if (!event.shiftKey) {
                this.selectedElements = [];
                this.engine.transformControl.detach();
            }

            const newlySelectedGroups = new Set<THREE.Object3D>();
            const tempVector = new THREE.Vector3();

            this.drawState.allPipes.forEach(p => {
                let isInBox = false;
                for (const child of p.children) {
                    if (child.userData.type === 'vertex') {
                        tempVector.copy(child.position);
                        tempVector.project(this.engine.camera);

                        let screenX = (tempVector.x * 0.5 + 0.5) * window.innerWidth;
                        let screenY = -(tempVector.y * 0.5 - 0.5) * window.innerHeight;

                        if (tempVector.z <= 1 && screenX >= minX && screenX <= maxX && screenY >= minY && screenY <= maxY) {
                            isInBox = true;
                            break;
                        }
                    }
                }

                if (isInBox) {
                    p.children.forEach(child => {
                        if (child.userData && child.userData.type) {
                            this.selectedElements.push({
                                pipeGroup: p,
                                type: child.userData.type,
                                index: child.userData.index,
                                startIndex: child.userData.startIndex,
                                endIndex: child.userData.endIndex
                            });
                        }
                    });
                    newlySelectedGroups.add(p);
                }
            });

            // Loop over structures
            this.buildStructures.forEach(struct => {
                struct.geometry.computeBoundingBox();
                const box = new THREE.Box3().copy(struct.geometry.boundingBox!).applyMatrix4(struct.matrixWorld);
                const center = new THREE.Vector3();
                box.getCenter(center);
                tempVector.copy(center);
                tempVector.project(this.engine.camera);

                let screenX = (tempVector.x * 0.5 + 0.5) * window.innerWidth;
                let screenY = -(tempVector.y * 0.5 - 0.5) * window.innerHeight;

                if (tempVector.z <= 1 && screenX >= minX && screenX <= maxX && screenY >= minY && screenY <= maxY) {
                    this.selectedElements.push({
                        type: 'structure',
                        object: struct
                    });
                    newlySelectedGroups.add(struct);
                }
            });

            if (newlySelectedGroups.size > 0) {
                const lastGroup = Array.from(newlySelectedGroups).pop();
                if (lastGroup) this.engine.transformControl.attach(lastGroup);
                this.store.statusText = `Status: Selected ${newlySelectedGroups.size} object(s).`;
            } else if (!event.shiftKey) {
                this.store.statusText = "Status: Selection cleared.";
            }
            this.updateSelectionState();
        }
    }

    private onKeyDown(e: KeyboardEvent) {
        if (e.key === 'Escape') {
            if (this.store.appMode === 'draw') {
                this.finalizeCurrentPipe();
            } else if (this.store.appMode === 'select') {
                this.selectedElements = [];
                this.engine.transformControl.detach();
                this.updateSelectionState();
            }
        }

        if (e.code === 'Space') {
            e.preventDefault();
            if (this.store.appMode === 'draw') {
                this.finalizeCurrentPipe();
            } else if (this.store.appMode === 'guide') {
                if (this.guideState.startPoint) {
                    this.guideState.startPoint = null;
                    if (this.guideState.ghostLine) this.guideState.ghostLine.visible = false;
                }
            }
            this.store.appMode = 'select';
            this.store.statusText = "Status: Switched to Select Mode";
        }

        if (e.ctrlKey || e.metaKey) {
            if (e.key === 'z' || e.key === 'Z') {
                e.preventDefault();
                if (this.store.appMode === 'draw' && this.drawState.points.length > 0) {
                    this.drawState.points.pop();
                    if (this.drawState.activePipe) {
                        this.engine.scene.remove(this.drawState.activePipe);
                        if (this.drawState.points.length >= 2) {
                            this.drawState.activePipe = createStraightPipeMesh(this.drawState.points, this.store.currentPipeColor, this.store.currentPipeRadius);
                            this.engine.scene.add(this.drawState.activePipe);
                        } else {
                            this.drawState.activePipe = null;
                        }
                    }
                    if (this.drawState.points.length > 0) {
                        this.lastIntersectPoint = this.drawState.points[this.drawState.points.length - 1]!.clone();
                    } else {
                        if (this.drawState.ghostPipe) this.drawState.ghostPipe.visible = false;
                    }
                    this.store.statusText = 'Status: Reverted last pipe segment.';
                    return;
                }

                if (e.shiftKey) this.performRedo();
                else this.performUndo();
            } else if (e.key === 'a' || e.key === 'A') {
                e.preventDefault();
                this.store.appMode = 'select';
                this.selectedElements = [];
                const newlySelectedGroups = new Set<THREE.Object3D>();

                this.buildStructures.forEach(struct => {
                    this.selectedElements.push({ type: 'structure', object: struct });
                    newlySelectedGroups.add(struct);
                });

                this.drawState.allPipes.forEach(group => {
                    group.children.forEach((c: any) => {
                        if (c.userData) {
                            if (c.userData.type === 'vertex' && !c.userData.isWireframeVisual && c.visible) {
                                this.selectedElements.push({ type: 'vertex', pipeGroup: group, index: c.userData.index, object: c });
                                newlySelectedGroups.add(c);
                            } else if (c.userData.type === 'edge' && !c.userData.isWireframeVisual && c.visible) {
                                this.selectedElements.push({ type: 'edge', pipeGroup: group, startIndex: c.userData.startIndex, endIndex: c.userData.endIndex, object: c });
                                newlySelectedGroups.add(c);
                            }
                        }
                    });
                });

                if (newlySelectedGroups.size > 0) {
                    const lastGroup = Array.from(newlySelectedGroups).pop();
                    if (lastGroup) this.engine.transformControl.attach(lastGroup);
                    this.store.statusText = `Status: Selected all ${newlySelectedGroups.size} object(s).`;
                }
                this.updateSelectionState();
                return;
            } else if (e.key === 'y' || e.key === 'Y') {
                e.preventDefault();
                this.performRedo();
            } else if (e.key === 'g' || e.key === 'G') {
                e.preventDefault();
                if (this.store.appMode !== 'select' || this.selectedElements.length === 0) return;

                if (e.shiftKey) {
                    // Explode
                    const groupsToProcess = new Set<THREE.Group>();
                    this.selectedElements.forEach(sel => {
                        if (sel.type === 'vertex' || sel.type === 'edge') {
                            groupsToProcess.add(sel.pipeGroup!);
                        }
                    });

                    if (groupsToProcess.size === 0) return;

                    groupsToProcess.forEach(group => {
                        const pts = (group as any).sourcePoints as THREE.Vector3[];
                        const baseColor = (group as any).materialColor;
                        const metaMap: any = { vertex: {}, edge: {} };
                        group.children.forEach((c: any) => {
                            if (c.userData.type === 'vertex') metaMap.vertex[c.userData.index] = { color: c.userData.color, fitting: c.userData.fitting };
                            if (c.userData.type === 'edge') metaMap.edge[c.userData.startIndex] = { color: c.userData.color };
                        });

                        this.engine.scene.remove(group);
                        this.drawState.allPipes = this.drawState.allPipes.filter(p => p !== group);

                        for (let i = 0; i < pts.length - 1; i++) {
                            const subPts = [pts[i]!.clone(), pts[i + 1]!.clone()];
                            const subMeta = { vertex: {} as any, edge: {} as any };
                            if (metaMap.vertex[i]) subMeta.vertex[0] = { ...metaMap.vertex[i] };
                            if (metaMap.vertex[i + 1]) subMeta.vertex[1] = { ...metaMap.vertex[i + 1] };
                            if (metaMap.edge[i]) subMeta.edge[0] = { ...metaMap.edge[i] };
                            const subGrp = createStraightPipeMesh(subPts, baseColor, (group as any).pipeRadius, subMeta);
                            this.engine.scene.add(subGrp);
                            this.drawState.allPipes.push(subGrp);
                        }
                        disposePipeMesh(group);
                    });

                    this.selectedElements = [];
                    this.engine.transformControl.detach();
                    this.updateSelectionState();
                    if (this.stateManager) this.stateManager.saveState();
                    this.store.statusText = `Status: Exploded ${groupsToProcess.size} networks into independent segments.`;
                }
            }
        }

        if (e.key === 'Backspace' || e.key === 'Delete') {
            if (this.store.appMode === 'select' && this.selectedElements.length > 0) {
                const groupsToRemove = new Set<THREE.Object3D>();
                const groupsToCleave = new Set<THREE.Group>();

                this.selectedElements.forEach(s => {
                    if (s.pipeGroup) {
                        const totalInGroup = s.pipeGroup.children.filter(c => c.userData.type).length;
                        const selFromGroup = this.selectedElements.filter(e => e.pipeGroup === s.pipeGroup).length;
                        if (selFromGroup === totalInGroup || selFromGroup > totalInGroup * 0.8) {
                            groupsToRemove.add(s.pipeGroup!);
                        } else {
                            groupsToCleave.add(s.pipeGroup!);
                        }
                    } else if (s.object) {
                        groupsToRemove.add(s.object!);
                    }
                });

                groupsToRemove.forEach(g => {
                    this.engine.scene.remove(g);
                    if (g instanceof THREE.Group) {
                        this.drawState.allPipes = this.drawState.allPipes.filter(p => p !== g);
                        disposePipeMesh(g);
                    } else if (g instanceof THREE.Mesh) {
                        this.buildStructures = this.buildStructures.filter(s => s !== g);
                    } else if (g instanceof THREE.LineSegments && g.userData && g.userData.type === 'guide') {
                        this.guideState.activeLines = this.guideState.activeLines.filter(l => l !== g);
                    }
                });

                groupsToCleave.forEach(group => {
                    const pts = (group as any).sourcePoints as THREE.Vector3[];
                    const baseColor = (group as any).materialColor;
                    const radius = (group as any).pipeRadius;
                    const metaMap = (group as any).metaMap || { vertex: {}, edge: {} };

                    const removeVertices = new Set<number>();
                    const removeEdges = new Set<number>();
                    this.selectedElements.filter(e => e.pipeGroup === group).forEach(e => {
                        if (e.type === 'vertex' && e.index !== undefined) removeVertices.add(e.index);
                        if (e.type === 'edge' && e.startIndex !== undefined) removeEdges.add(e.startIndex);
                    });

                    this.engine.scene.remove(group);
                    this.drawState.allPipes = this.drawState.allPipes.filter(p => p !== group);

                    let currentSubPts: THREE.Vector3[] = [];
                    let currentMeta: any = { vertex: {}, edge: {} };

                    const finishSubPipe = () => {
                        if (currentSubPts.length > 1) {
                            const subGrp = createStraightPipeMesh(currentSubPts, baseColor, radius, currentMeta);
                            this.engine.scene.add(subGrp);
                            this.drawState.allPipes.push(subGrp);
                        }
                        currentSubPts = [];
                        currentMeta = { vertex: {}, edge: {} };
                    };

                    for (let i = 0; i < pts.length; i++) {
                        if (removeVertices.has(i)) {
                            finishSubPipe();
                            continue;
                        }

                        currentSubPts.push(pts[i]!.clone());
                        currentMeta.vertex[currentSubPts.length - 1] = metaMap.vertex[i] ? { ...metaMap.vertex[i] } : {};

                        if (i < pts.length - 1) {
                            if (removeEdges.has(i)) {
                                finishSubPipe();
                            } else {
                                currentMeta.edge[currentSubPts.length - 1] = metaMap.edge[i] ? { ...metaMap.edge[i] } : {};
                            }
                        }
                    }
                    finishSubPipe();
                    disposePipeMesh(group);
                });

                this.selectedElements = [];
                this.engine.transformControl.detach();
                this.updateSelectionState();
                this.autoConnectPipes(); // Automatically recalculate and restore joint topologies when pieces are removed
                this.store.statusText = 'Status: Selected objects deleted / network cleaved.';
                if (this.stateManager) this.stateManager.saveState();
                return;
            }
        }

        if (this.store.appMode === 'select' && this.selectedElements.length > 0) {
            if (e.key === 'g' || e.key === 'G') {
                this.engine.transformControl.setMode('translate');
                this.store.statusText = 'Gizmo: Translate Mode (G)';
            } else if (e.key === 'r' || e.key === 'R') {
                this.engine.transformControl.setMode('rotate');
                this.store.statusText = 'Gizmo: Rotate Mode (R)';
            } else if (e.key === 's' || e.key === 'S') {
                this.engine.transformControl.setMode('scale');
                this.store.statusText = 'Gizmo: Scale Mode (S)';
            }
        }

        if (e.key === 'h' || e.key === 'H') {
            if (this.engine.axesReferenceGroup) {
                this.engine.axesReferenceGroup.visible = !this.engine.axesReferenceGroup.visible;
                this.store.statusText = `Status: Reference Axes ${this.engine.axesReferenceGroup.visible ? 'Showed' : 'Hidden'}`;
            }
        }

        if (e.key === 'w' || e.key === 'W') {
            this.isWireframeMode = !this.isWireframeMode;
            this.store.isWireframeMode = this.isWireframeMode; // reflect in UI

            if (!this.structureInvisibleMaterial) {
                this.structureInvisibleMaterial = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
            }

            this.engine.scene.traverse((child) => {
                if (child.userData) {
                    if (child.userData.isWireframeVisual) {
                        child.visible = this.isWireframeMode;
                    } else if (child.userData.isStandardRender) {
                        child.visible = !this.isWireframeMode;
                    } else if ((child.userData.type === 'structure' || child.userData.isStructure) && child instanceof THREE.Mesh) {
                        if (!child.userData.originalMaterial) child.userData.originalMaterial = child.material;
                        child.material = this.isWireframeMode ? this.structureInvisibleMaterial : child.userData.originalMaterial;
                    }
                }
            });
            this.updateSelectionState(); // refresh active blinking to toggle visuals
            this.updateStructureVisuals(); // explicitly force structure visuals update

            this.store.statusText = `Status: Render Mode — ${this.isWireframeMode ? 'Wireframe' : 'Solid'}`;
        }

        // Tab: toggle Edit Mode / Object Mode (selection depth, independent of render mode)
        if (e.key === 'Tab') {
            e.preventDefault(); // prevent browser focus traversal
            this.store.isEditMode = !this.store.isEditMode;
            // Also clear any active selection so the switch feels clean
            this.selectedElements = [];
            this.engine.transformControl.detach();
            this.engine.transformControl.showX = true;
            this.engine.transformControl.showY = true;
            this.engine.transformControl.showZ = true;
            this.engine.transformControl.setSpace('world');
            if (this.activeFaceGizmo && this.activeFaceGizmo.parent) {
                this.engine.scene.remove(this.activeFaceGizmo);
                this.activeFaceGizmo = null;
            }
            this.updateSelectionState();
            this.store.statusText = this.store.isEditMode
                ? 'Status: Edit Mode — click a joint or segment to select it.'
                : 'Status: Object Mode — click a pipe to select it.';
            return;
        }

        // Sub-Object Selection Mode toggles (1, 2, 3) inside Edit Mode
        if (this.store.isEditMode) {
            if (e.key === '1') {
                this.store.subSelectionMode = 'vertex';
                this.updateSelectionState();
                this.store.statusText = 'Selection Mode: Vertex (1)';
                return;
            } else if (e.key === '2') {
                this.store.subSelectionMode = 'edge';
                this.updateSelectionState();
                this.store.statusText = 'Selection Mode: Edge (2)';
                return;
            } else if (e.key === '3') {
                this.store.subSelectionMode = 'face';
                this.updateSelectionState();
                this.store.statusText = 'Selection Mode: Face (3)';
                return;
            }
        }

        if (e.key === 'o' || e.key === 'O') {
            this.engine.resetView();
            this.store.statusText = 'Status: View reset to origin (isometric home).';
        }

        // Numeric Injection
        const isNumericOrControl = e.key === '-' || e.key === '.' || e.key === 'Backspace' || e.key === 'Enter' || (e.key >= '0' && e.key <= '9');
        if (!e.ctrlKey && !e.metaKey && !e.shiftKey && isNumericOrControl) {
            // Guide length injection
            if (this.store.appMode === 'guide' && this.guideState.startPoint) {
                if (e.key === 'Backspace') {
                    if (this.store.lengthBuffer.length > 0) {
                        this.store.lengthBuffer = this.store.lengthBuffer.slice(0, -1);
                    }
                } else if (e.key === 'Enter') {
                    if (this.store.lengthBuffer.length > 0) {
                        const val = parseFloat(this.store.lengthBuffer);
                        if (!isNaN(val)) {
                            const newGuide = this.buildInfiniteLine(this.lastIntersectPoint!.clone(), this.store.activeAxis);
                            this.engine.scene.add(newGuide);
                            this.guideState.activeLines.push(newGuide);

                            this.guideState.startPoint = null;
                            this.store.lengthBuffer = '';
                            this.store.statusText = `Status: Built guide at ${val} offset.`;
                        }
                    }
                } else {
                    if (e.key === '-' && this.store.lengthBuffer.length > 0) return;
                    if (e.key === '.' && this.store.lengthBuffer.includes('.')) return;
                    this.store.lengthBuffer += e.key;
                }
                return;
            }

            // Draw length injection
            if (this.store.appMode === 'draw' && this.drawState.points.length > 0) {
                if (e.key === 'Backspace') {
                    if (this.store.lengthBuffer.length > 0) {
                        this.store.lengthBuffer = this.store.lengthBuffer.slice(0, -1);
                    }
                } else if (e.key === 'Enter') {
                    if (this.store.lengthBuffer.length > 0) {
                        const val = parseFloat(this.store.lengthBuffer);
                        this.store.lengthBuffer = '';

                        if (!isNaN(val)) {
                            const lastPt = this.drawState.points[this.drawState.points.length - 1];
                            let dir = new THREE.Vector3();
                            if (this.lastIntersectPoint) {
                                dir.copy(this.lastIntersectPoint).sub(lastPt!);
                            }

                            // Rigorous Axis Locking logic
                            if (this.store.activeAxis === 'x') {
                                dir.set(Math.sign(dir.x) || 1, 0, 0);
                            } else if (this.store.activeAxis === 'y') {
                                dir.set(0, 0, Math.sign(dir.z) || 1); // Grid Y matches Three.js Z horizontally
                            } else if (this.store.activeAxis === 'z') {
                                dir.set(0, Math.sign(dir.y) || 1, 0); // Grid Z matches Three.js Y vertically
                            } else {
                                if (dir.lengthSq() < 0.001) return; // Unhandled free direction
                            }
                            dir.normalize();

                            const newPt = lastPt!.clone().add(dir.multiplyScalar(val));
                            // Snap formatting
                            newPt.x = Math.round(newPt.x * 100) / 100;
                            newPt.y = Math.round(newPt.y * 100) / 100;
                            newPt.z = Math.round(newPt.z * 100) / 100;

                            this.drawState.points.push(newPt);

                            if (this.drawState.points.length >= 2) {
                                if (this.drawState.activePipe) {
                                    this.engine.scene.remove(this.drawState.activePipe);
                                    // Todo: properly dispose geometry
                                }
                                this.drawState.activePipe = createStraightPipeMesh(this.drawState.points, this.store.currentPipeColor, this.store.currentPipeRadius);
                                this.engine.scene.add(this.drawState.activePipe);
                            }

                            if (this.drawState.ghostPipe) {
                                this.drawState.ghostPipe.visible = false;
                            }

                            if (this.drawState.tempMarker) {
                                this.engine.scene.remove(this.drawState.tempMarker);
                                this.drawState.tempMarker = null;
                            }

                            this.lastIntersectPoint = newPt.clone();
                            this.store.statusText = `Status: Built ${val} unit segment. Click or type to continue.`;
                        }
                    }
                } else {
                    if (e.key === '-' && this.store.lengthBuffer.length > 0) return;
                    if (e.key === '.' && this.store.lengthBuffer.includes('.')) return;
                    this.store.lengthBuffer += e.key;
                }
            }
        } else if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
            // Axis shortcuts
            if (e.key === 'x' || e.key === 'X') {
                if (this.store.appMode === 'select') this.store.setAppMode('draw');

                if (this.chordFirstKey && this.chordFirstKey !== 'x') {
                    // ── Second key of a chord ──────────────────────────────────────────
                    clearTimeout(this.chordTimer!);
                    const first = this.chordFirstKey;
                    this.chordFirstKey = null;
                    this.chordTimer = null;

                    if (first === 'z') {
                        // Z→X: XY floor + X direction (same effect as plain X)
                        this.drawConstraint = 'xy-x';
                        this.store.setActiveAxis('x');
                        this.engine.highlightActiveGrid('x');
                        this.store.statusText = 'Status: [Z-plane · X rail] — drawing on floor (XY) along X.';
                    } else if (first === 'y') {
                        // Y→X: XZ back-wall + X direction
                        this.drawConstraint = 'xz-x';
                        this.store.setActiveAxis('f'); // disable single-axis locks
                        this.engine.highlightActiveGrid('f');
                        this.store.statusText = 'Status: [Y-plane · X rail] — drawing on back wall (XZ) along X.';
                    }
                } else {
                    // ── First key (or solo press) — start chord window ─────────────
                    this.chordFirstKey = 'x';
                    if (this.chordTimer) clearTimeout(this.chordTimer);
                    this.chordTimer = setTimeout(() => {
                        // No second key arrived: treat as plain X
                        this.chordFirstKey = null;
                        this.chordTimer = null;
                        this.drawConstraint = null;
                        this.store.setActiveAxis('x');
                        this.engine.highlightActiveGrid('x');
                        if (this.store.appMode === 'draw') this.store.statusText = 'Status: Switched to [X-Axis] lock.';
                    }, this.CHORD_MS);
                    // X draws on the floor (XY plane) → show the horizontal grid
                    if (this.engine.gridHorizontal) {
                        const newVis = !this.engine.gridHorizontal.visible;
                        this.engine.gridHorizontal.visible = newVis;
                        const fine = (this.engine.gridHorizontal as any).userData?.fineLayer;
                        if (fine) fine.visible = newVis;
                    }
                }

            } else if (e.key === 'y' || e.key === 'Y') {
                if (this.store.appMode === 'select') this.store.setAppMode('draw');

                if (this.chordFirstKey && this.chordFirstKey !== 'y') {
                    clearTimeout(this.chordTimer!);
                    const first = this.chordFirstKey;
                    this.chordFirstKey = null;
                    this.chordTimer = null;

                    if (first === 'z') {
                        // Z→Y: XY floor + Y direction (same effect as plain Y)
                        this.drawConstraint = 'xy-y';
                        this.store.setActiveAxis('y');
                        this.engine.highlightActiveGrid('y');
                        this.store.statusText = 'Status: [Z-plane · Y rail] — drawing on floor (XY) along Y.';
                    } else if (first === 'x') {
                        // X→Y: YZ side-wall + Y direction
                        this.drawConstraint = 'yz-y';
                        this.store.setActiveAxis('f');
                        this.engine.highlightActiveGrid('f');
                        this.store.statusText = 'Status: [X-plane · Y rail] — drawing on side wall (YZ) along Y.';
                    }
                } else {
                    this.chordFirstKey = 'y';
                    if (this.chordTimer) clearTimeout(this.chordTimer);
                    this.chordTimer = setTimeout(() => {
                        this.chordFirstKey = null;
                        this.chordTimer = null;
                        this.drawConstraint = null;
                        this.store.setActiveAxis('y');
                        this.engine.highlightActiveGrid('y');
                        if (this.store.appMode === 'draw') this.store.statusText = 'Status: Switched to [Y-Axis / Depth] lock.';
                    }, this.CHORD_MS);
                    // Y draws on the floor (XY plane) → show the horizontal grid
                    if (this.engine.gridHorizontal) {
                        const newVis = !this.engine.gridHorizontal.visible;
                        this.engine.gridHorizontal.visible = newVis;
                        const fine = (this.engine.gridHorizontal as any).userData?.fineLayer;
                        if (fine) fine.visible = newVis;
                    }
                }

            } else if (e.key === 'z' || e.key === 'Z') {
                if (this.store.appMode === 'select') this.store.setAppMode('draw');

                if (this.chordFirstKey && this.chordFirstKey !== 'z') {
                    clearTimeout(this.chordTimer!);
                    const first = this.chordFirstKey;
                    this.chordFirstKey = null;
                    this.chordTimer = null;

                    if (first === 'x') {
                        // X→Z: YZ side-wall + Z direction
                        this.drawConstraint = 'yz-z';
                        this.store.setActiveAxis('f');
                        this.engine.highlightActiveGrid('f');
                        this.store.statusText = 'Status: [X-plane · Z rail] — drawing on side wall (YZ) along Z.';
                    } else if (first === 'y') {
                        // Y→Z: XZ back-wall + Z direction
                        this.drawConstraint = 'xz-z';
                        this.store.setActiveAxis('f');
                        this.engine.highlightActiveGrid('f');
                        this.store.statusText = 'Status: [Y-plane · Z rail] — drawing on back wall (XZ) along Z.';
                    }
                } else {
                    this.chordFirstKey = 'z';
                    if (this.chordTimer) clearTimeout(this.chordTimer);
                    this.chordTimer = setTimeout(() => {
                        this.chordFirstKey = null;
                        this.chordTimer = null;
                        this.drawConstraint = null;
                        this.store.setActiveAxis('z');
                        this.engine.highlightActiveGrid('z');
                        if (this.store.appMode === 'draw') this.store.statusText = 'Status: Switched to [Z-Axis / Vertical] lock.';
                    }, this.CHORD_MS);
                    // Z draws vertically → show the wall grid the camera faces
                    this.toggleVerticalGridByCameraAngle();
                    // Pre-highlight: we don't know which wall yet, but highlightActiveGrid('z')
                    // will pick whichever vertical grid is now visible after the toggle
                    this.engine.highlightActiveGrid('z');
                }

            } else if (e.key === 'f' || e.key === 'F') {
                this.store.setActiveAxis('f');
                this.engine.highlightActiveGrid(null); // clear any axis highlight
                if (this.store.appMode === 'draw') this.store.statusText = `Status: Switched to [Free / Diagonal] lock.`;
            } else if (e.key === 'p' || e.key === 'P') {
                this.store.setAppMode('draw');
            } else if (e.key === 'v' || e.key === 'V') {
                this.store.setAppMode('select');
            } else if (e.key === 't' || e.key === 'T') {
                this.store.setAppMode('guide');
            } else if (e.key === 'c' || e.key === 'C') {
                this.centerView();
            } else if (e.key === 'b' || e.key === 'B') {
                this.handleAddStructure(new CustomEvent('add-structure', { detail: { type: 'box' } }));
            }
        }


    }

    public dispose() {
        window.removeEventListener('pointermove', this.onPointerMove);
        window.removeEventListener('pointerdown', this.onPointerDown);
        window.removeEventListener('pointerup', this.onPointerUp);
        window.removeEventListener('keydown', this.onKeyDown);
        this.engine.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
        window.removeEventListener('update-pipe-properties', this.handlePipePropertiesUpdate as EventListener);
        window.removeEventListener('add-structure', this.handleAddStructure as EventListener);
        window.removeEventListener('toggle-xray', this.handleToggleXRay as EventListener);
        window.removeEventListener('separate-face', this.handleSeparateFace as EventListener);
        window.removeEventListener('plumber-undo', this.performUndo);
        window.removeEventListener('plumber-redo', this.performRedo);
        window.removeEventListener('plumber-center-view', this.centerView);

        if (this.selectionBoxEl?.parentNode) {
            this.selectionBoxEl.parentNode.removeChild(this.selectionBoxEl);
        }
    }

    private handlePipePropertiesUpdate(event: CustomEvent) {
        if (this.selectedElements.length === 0) return;

        const detail = event.detail;
        const groupsToRebuild = new Set<THREE.Group>();

        this.selectedElements.forEach(sel => {
            if (sel.pipeGroup) {
                const group: any = sel.pipeGroup;
                if (!group.metaMap) group.metaMap = { vertex: {}, edge: {} };

                if (detail.color) {
                    if (sel.type === 'vertex' && sel.index !== undefined) {
                        if (!group.metaMap.vertex[sel.index]) group.metaMap.vertex[sel.index] = {};
                        group.metaMap.vertex[sel.index].color = detail.color;
                    }
                    if (sel.type === 'edge' && sel.startIndex !== undefined) {
                        if (!group.metaMap.edge[sel.startIndex]) group.metaMap.edge[sel.startIndex] = {};
                        group.metaMap.edge[sel.startIndex].color = detail.color;
                    }
                }

                if (detail.radius) {
                    // Radius applies to the entire group in our geometry model right now
                    group.pipeRadius = detail.radius;
                }

                if (detail.fitting !== undefined) {
                    if (sel.type === 'vertex' && sel.index !== undefined) {
                        if (!group.metaMap.vertex[sel.index]) group.metaMap.vertex[sel.index] = {};
                        group.metaMap.vertex[sel.index].fitting = detail.fitting;
                    }
                }

                groupsToRebuild.add(sel.pipeGroup);
            }
        });

        // Snapshot what was selected before rebuilding (to restore precisely after)
        const prevSelected = this.selectedElements.map(s => ({ ...s }));

        groupsToRebuild.forEach(group => {
            const color = (group as any).materialColor;
            const radius = (group as any).pipeRadius;
            const metaMap = (group as any).metaMap || { vertex: {}, edge: {} };

            const newGroup = createStraightPipeMesh((group as any).sourcePoints, color, radius, metaMap);
            this.engine.scene.remove(group);
            disposePipeMesh(group);

            this.drawState.allPipes = this.drawState.allPipes.filter(p => p !== group);
            this.engine.scene.add(newGroup);
            this.drawState.allPipes.push(newGroup);

            // Restore selection on the new group, preserving Edit Mode precision.
            this.engine.transformControl.detach();
            this.engine.transformControl.attach(newGroup);
            this.selectedElements = this.selectedElements.filter(s => s.pipeGroup !== group);

            if (this.store.isEditMode) {
                // Edit Mode: restore only the exact sub-element(s) by type+index so the user sees the
                // colored joint/segment still highlighted after the rebuild.
                prevSelected
                    .filter(s => s.pipeGroup === group)
                    .forEach(prev => {
                        const match = newGroup.children.find(c =>
                            c.userData?.type === prev.type &&
                            !c.userData?.isWireframeVisual &&
                            (prev.type === 'vertex'
                                ? c.userData.index === prev.index
                                : c.userData.startIndex === prev.startIndex && c.userData.endIndex === prev.endIndex)
                        ) ?? null;
                        if (match) {
                            this.selectedElements.push({
                                pipeGroup: newGroup,
                                type: match.userData.type,
                                index: match.userData.index,
                                startIndex: match.userData.startIndex,
                                endIndex: match.userData.endIndex,
                                object: match instanceof THREE.Mesh || match instanceof THREE.Points ? match : undefined,
                            });
                            this.engine.transformControl.attach(match);
                        }
                    });
            } else {
                // Object Mode: restore whole-group selection (all children)
                newGroup.children.forEach(child => {
                    if (child.userData?.type && !child.userData?.isWireframeVisual) {
                        this.selectedElements.push({
                            pipeGroup: newGroup,
                            type: child.userData.type,
                            index: child.userData.index,
                            startIndex: child.userData.startIndex,
                            endIndex: child.userData.endIndex,
                        });
                    }
                });
            }
        });

        this.updateSelectionState();

        if (this.stateManager) this.stateManager.saveState();
    }
}
