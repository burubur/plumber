import * as THREE from 'three';
import { PlumberEngine } from './PlumberEngine';
import { usePlumberStore } from '../store/plumberStore';
import { createStraightPipeMesh } from './PipeGenerator';

export class InteractionManager {
    private engine: PlumberEngine;
    private store: ReturnType<typeof usePlumberStore>;

    private raycaster = new THREE.Raycaster();
    private mouse = new THREE.Vector2();
    private geometryPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

    private drawState = {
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

    // private lastIntersectPoint: THREE.Vector3 | null = null;

    // Extracted selection box variables
    private isBoxSelecting = false;
    private boxStartPos = { x: 0, y: 0 };
    private selectedElements: { pipeGroup: THREE.Group, type: string, index: number, startIndex: number, endIndex: number }[] = [];

    private selectionBoxEl: HTMLElement | null = null;

    constructor(engine: PlumberEngine) {
        this.engine = engine;
        this.store = usePlumberStore();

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

        window.addEventListener('pointermove', this.onPointerMove);
        window.addEventListener('pointerdown', this.onPointerDown);
        window.addEventListener('pointerup', this.onPointerUp);
        window.addEventListener('keydown', this.onKeyDown);
        window.addEventListener('update-pipe-properties', this.handlePipePropertiesUpdate as EventListener);
    }

    private justDraggedGizmo = false;
    public setJustDraggedGizmo(val: boolean) {
        this.justDraggedGizmo = val;
    }

    /*
    private buildInfiniteLine(point: THREE.Vector3, axisCode: string) {
        const size = 10000;
        const pts = [];
        if (axisCode === 'x') {
            pts.push(new THREE.Vector3(point.x - size, point.y, point.z));
            pts.push(new THREE.Vector3(point.x + size, point.y, point.z));
        } else if (axisCode === 'y') {
            pts.push(new THREE.Vector3(point.x, point.y, point.z - size));
            pts.push(new THREE.Vector3(point.x, point.y, point.z + size));
        } else if (axisCode === 'z') {
            pts.push(new THREE.Vector3(point.x, point.y - size, point.z));
            pts.push(new THREE.Vector3(point.x, point.y + size, point.z));
        }
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const guideMaterial = new THREE.LineDashedMaterial({ color: 0x94a3b8, dashSize: 0.5, gapSize: 0.5 });
        const line = new THREE.LineSegments(geo, guideMaterial);
        line.userData = { type: 'guide' };
        line.computeLineDistances();
        return line;
    }
    */

    private getIntersectPoint(event: PointerEvent): THREE.Vector3 | null {
        this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
        this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
        this.raycaster.setFromCamera(this.mouse, this.engine.camera);

        const intersectPoint = new THREE.Vector3();

        // Just ground intersect for now to bootstrap
        if (this.drawState.points.length === 0 && !this.guideState.startPoint) {
            this.geometryPlane.set(new THREE.Vector3(0, 1, 0), 0);
            this.raycaster.ray.intersectPlane(this.geometryPlane, intersectPoint);
            if (intersectPoint) {
                intersectPoint.x = Math.round(intersectPoint.x);
                // Horizontal drawing only
                intersectPoint.y = 0;
                intersectPoint.z = Math.round(intersectPoint.z);
                return intersectPoint;
            }
        } else {
            const lastPt = this.drawState.points.length > 0
                ? this.drawState.points[this.drawState.points.length - 1]
                : this.guideState.startPoint!;

            this.geometryPlane.constant = -lastPt!.y;
            this.geometryPlane.set(new THREE.Vector3(0, 1, 0), this.geometryPlane.constant);
            this.raycaster.ray.intersectPlane(this.geometryPlane, intersectPoint);

            if (intersectPoint) {
                intersectPoint.y = lastPt!.y;
                intersectPoint.x = Math.round(intersectPoint.x);
                intersectPoint.z = Math.round(intersectPoint.z);

                if (this.store.activeAxis === 'x') intersectPoint.z = lastPt!.z;
                if (this.store.activeAxis === 'y') intersectPoint.x = lastPt!.x;
                return intersectPoint;
            }
        }
        return null;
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

        this.store.statusText = 'Status: Pipe network placed. Draw a new segment.';
    }

    private onPointerDown(event: PointerEvent) {
        if ((event.target as HTMLElement).closest('.excalidraw-toolbar') || (event.target as HTMLElement).closest('.excalidraw-panel') || (event.target as HTMLElement).closest('#context-menu')) {
            return;
        }

        if (this.store.contextMenuActive && event.button === 0) {
            this.store.contextMenuActive = false;
        }

        if (this.store.appMode === 'draw') {
            if (event.button === 2) {
                this.finalizeCurrentPipe();
                return;
            }

            if (event.button !== 0) return;

            const pt = this.getIntersectPoint(event);
            if (!pt) return;

            if (this.drawState.points.length === 0) {
                this.drawState.tempMarker = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 16), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
                this.drawState.tempMarker.position.copy(pt);
                this.engine.scene.add(this.drawState.tempMarker);
                this.drawState.points.push(pt.clone());
                this.store.statusText = `Status: Point set. Dragging. Right-Click to finish.`;
            } else {
                const lastPt = this.drawState.points[this.drawState.points.length - 1];
                if (lastPt!.distanceTo(pt) < 0.1) return;

                this.drawState.points.push(pt.clone());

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
            this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
            this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
            this.raycaster.setFromCamera(this.mouse, this.engine.camera);

            const selectableMeshes: THREE.Object3D[] = [];
            this.drawState.allPipes.forEach(group => {
                selectableMeshes.push(...group.children);
            });

            const intersects = this.raycaster.intersectObjects(selectableMeshes, false);

            if (event.button === 2) {
                if (intersects.length > 0) {
                    let hitObj = intersects[0]!.object as THREE.Mesh;
                    const group = hitObj.parent as THREE.Group;
                    const targetGroup = (hitObj.parent && hitObj.parent.userData && hitObj.parent.userData.type) ? hitObj.parent!.parent as THREE.Group : group;

                    if (!this.selectedElements.some(e => e.pipeGroup === targetGroup)) {
                        this.selectedElements = [];
                        targetGroup.children.forEach(child => {
                            if (child.userData && child.userData.type) {
                                this.selectedElements.push({
                                    pipeGroup: targetGroup,
                                    type: child.userData.type,
                                    index: child.userData.index,
                                    startIndex: child.userData.startIndex,
                                    endIndex: child.userData.endIndex
                                });
                            }
                        });
                        this.engine.transformControl.attach(targetGroup);
                    }
                }
                if (this.selectedElements.length > 0) {
                    this.store.contextMenuActive = true;
                    this.store.contextMenuPosition = { x: event.clientX, y: event.clientY };
                }
                return;
            }

            if (event.button !== 0) return;

            if (intersects.length > 0) {
                let hitObj = intersects[0]!.object as THREE.Mesh;
                if (!event.shiftKey) {
                    this.selectedElements = [];
                    this.engine.transformControl.detach();
                }

                const group = hitObj.parent as THREE.Group;
                const targetGroup = (hitObj.parent && hitObj.parent.userData && hitObj.parent.userData.type) ? hitObj.parent!.parent as THREE.Group : group;

                targetGroup.children.forEach(child => {
                    if (child.userData && child.userData.type) {
                        this.selectedElements.push({
                            pipeGroup: targetGroup,
                            type: child.userData.type,
                            index: child.userData.index,
                            startIndex: child.userData.startIndex,
                            endIndex: child.userData.endIndex
                        });
                    }
                });

                this.engine.transformControl.attach(targetGroup);
                this.store.statusText = `Status: Object Selected.`;
            } else if (!this.justDraggedGizmo) {
                if (!event.shiftKey) {
                    this.selectedElements = [];
                    this.engine.transformControl.detach();
                    this.store.statusText = "Status: Selection cleared.";
                }

                this.isBoxSelecting = true;
                this.boxStartPos = { x: event.clientX, y: event.clientY };
                if (this.selectionBoxEl) {
                    this.selectionBoxEl.style.display = 'block';
                    this.selectionBoxEl.style.left = this.boxStartPos.x + 'px';
                    this.selectionBoxEl.style.top = this.boxStartPos.y + 'px';
                    this.selectionBoxEl.style.width = '0px';
                    this.selectionBoxEl.style.height = '0px';
                }
            }
        }
    }

    private onPointerMove(event: PointerEvent) {
        if (this.isBoxSelecting && this.selectionBoxEl) {
            const currentX = event.clientX;
            const currentY = event.clientY;

            const left = Math.min(this.boxStartPos.x, currentX);
            const top = Math.min(this.boxStartPos.y, currentY);
            const width = Math.abs(currentX - this.boxStartPos.x);
            const height = Math.abs(currentY - this.boxStartPos.y);

            this.selectionBoxEl.style.left = left + 'px';
            this.selectionBoxEl.style.top = top + 'px';
            this.selectionBoxEl.style.width = width + 'px';
            this.selectionBoxEl.style.height = height + 'px';
            return;
        }

        if (this.store.appMode !== 'draw' || this.drawState.points.length === 0) return;

        const pt = this.getIntersectPoint(event);
        if (!pt) return;

        const lastPt = this.drawState.points[this.drawState.points.length - 1];
        if (lastPt!.distanceTo(pt) < 0.1) {
            if (this.drawState.ghostPipe) this.drawState.ghostPipe.visible = false;
            return;
        }

        if (!this.drawState.ghostPipe) {
            const ghostGeo = new THREE.TubeGeometry(new THREE.LineCurve3(lastPt, pt), 4, 0.0125, 8, false);
            const ghostMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.6 });
            this.drawState.ghostPipe = new THREE.Mesh(ghostGeo, ghostMat);
            this.engine.scene.add(this.drawState.ghostPipe);
        } else {
            this.drawState.ghostPipe.visible = true;
            this.drawState.ghostPipe.geometry.dispose();
            this.drawState.ghostPipe.geometry = new THREE.TubeGeometry(new THREE.LineCurve3(lastPt, pt), 4, 0.0125, 8, false);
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

            const newlySelectedGroups = new Set<THREE.Group>();
            const tempVector = new THREE.Vector3();

            this.drawState.allPipes.forEach(group => {
                let isInBox = false;
                for (const child of group.children) {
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
                    group.children.forEach(child => {
                        if (child.userData && child.userData.type) {
                            this.selectedElements.push({
                                pipeGroup: group,
                                type: child.userData.type,
                                index: child.userData.index,
                                startIndex: child.userData.startIndex,
                                endIndex: child.userData.endIndex
                            });
                        }
                    });
                    newlySelectedGroups.add(group);
                }
            });

            if (newlySelectedGroups.size > 0) {
                const lastGroup = Array.from(newlySelectedGroups).pop();
                if (lastGroup) this.engine.transformControl.attach(lastGroup);
                this.store.statusText = `Status: Selected ${newlySelectedGroups.size} object(s).`;
            } else if (!event.shiftKey) {
                this.store.statusText = "Status: Selection cleared.";
            }
        }
    }

    private onKeyDown(e: KeyboardEvent) {
        if (e.key === 'Escape') {
            if (this.store.appMode === 'draw') {
                this.finalizeCurrentPipe();
            } else if (this.store.appMode === 'select') {
                this.selectedElements = [];
                this.engine.transformControl.detach();
            }
        }

        if (e.key === 'Backspace' || e.key === 'Delete') {
            if (this.store.appMode === 'select' && this.selectedElements.length > 0) {
                const groupsToRemove = new Set<THREE.Group>();
                this.selectedElements.forEach(s => groupsToRemove.add(s.pipeGroup));

                groupsToRemove.forEach(g => {
                    this.engine.scene.remove(g);
                    this.drawState.allPipes = this.drawState.allPipes.filter(p => p !== g);
                });
                this.selectedElements = [];
                this.engine.transformControl.detach();
                this.store.statusText = 'Status: Selected objects deleted.';
            }
        }
    }

    public dispose() {
        window.removeEventListener('pointermove', this.onPointerMove);
        window.removeEventListener('pointerdown', this.onPointerDown);
        window.removeEventListener('pointerup', this.onPointerUp);
        window.removeEventListener('keydown', this.onKeyDown);
        window.removeEventListener('update-pipe-properties', this.handlePipePropertiesUpdate as EventListener);

        if (this.selectionBoxEl?.parentNode) {
            this.selectionBoxEl.parentNode.removeChild(this.selectionBoxEl);
        }
    }

    private handlePipePropertiesUpdate(event: CustomEvent) {
        if (this.selectedElements.length === 0) return;

        const detail = event.detail;
        const groupsToRebuild = new Set<THREE.Group>();
        this.selectedElements.forEach(s => groupsToRebuild.add(s.pipeGroup));

        groupsToRebuild.forEach(group => {
            const color = detail.color || (group as any).materialColor;
            const radius = detail.radius || (group as any).pipeRadius;

            const newGroup = createStraightPipeMesh((group as any).sourcePoints, color, radius, (group as any).metaMap || { vertex: {}, edge: {} });
            this.engine.scene.remove(group);
            this.drawState.allPipes = this.drawState.allPipes.filter(p => p !== group);
            this.engine.scene.add(newGroup);
            this.drawState.allPipes.push(newGroup);

            if (this.engine.transformControl.object === group) {
                this.engine.transformControl.detach();
                this.engine.transformControl.attach(newGroup);

                this.selectedElements = [];
                newGroup.children.forEach(child => {
                    if (child.userData && child.userData.type) {
                        this.selectedElements.push({
                            pipeGroup: newGroup,
                            type: child.userData.type,
                            index: child.userData.index,
                            startIndex: child.userData.startIndex,
                            endIndex: child.userData.endIndex
                        });
                    }
                });
            }
        });
    }
}
