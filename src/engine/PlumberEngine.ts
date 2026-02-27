import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { InteractionManager } from './InteractionManager';
import { animateFlowIndicators } from './PipeGenerator';

export class PlumberEngine {
    public renderer!: THREE.WebGLRenderer;
    public camera!: THREE.PerspectiveCamera;
    public scene!: THREE.Scene;
    public controls!: OrbitControls;
    public transformControl!: TransformControls;

    private canvas!: HTMLCanvasElement;
    private resizeObserver!: ResizeObserver;
    private interactionManager!: InteractionManager;

    public gridHorizontal!: THREE.GridHelper;
    public gridVerticalXZ!: THREE.GridHelper;
    public gridVerticalYZ!: THREE.GridHelper;

    // Default grid colors — must match initHelper constants
    private static readonly GRID_COLOR_COARSE = 0x6b8fa8;
    private static readonly GRID_COLOR_FINE = 0x94afc7;
    private static readonly GRID_COLOR_ACTIVE_COARSE = 0xcc2200; // red accent lines
    private static readonly GRID_COLOR_ACTIVE_FINE = 0xff6644; // red fine lines

    /**
     * Recolor grids to give a clear visual cue about the active draw plane.
     *
     * axis mapping:
     *   'x' | 'y' → floor / XY plane (gridHorizontal) turns red
     *   'z'       → whichever vertical grid is currently visible turns red
     *   null | 'f'→ restore all grids to default colors
     */
    public highlightActiveGrid(axis: 'x' | 'y' | 'z' | 'f' | null): void {
        const resetGrid = (grid: THREE.GridHelper) => {
            if (!grid) return;
            const mat = grid.material as THREE.LineBasicMaterial | THREE.LineBasicMaterial[];
            const mats = Array.isArray(mat) ? mat : [mat];
            // GridHelper uses two materials: [0] = center line, [1] = grid lines
            // setColors re-applies the two-color setup cleanly
            if (mats[0]) mats[0].color.setHex(PlumberEngine.GRID_COLOR_COARSE);
            if (mats[1]) mats[1].color.setHex(PlumberEngine.GRID_COLOR_FINE);
        };

        const activateGrid = (grid: THREE.GridHelper) => {
            if (!grid) return;
            const mat = grid.material as THREE.LineBasicMaterial | THREE.LineBasicMaterial[];
            const mats = Array.isArray(mat) ? mat : [mat];
            if (mats[0]) mats[0].color.setHex(PlumberEngine.GRID_COLOR_ACTIVE_COARSE);
            if (mats[1]) mats[1].color.setHex(PlumberEngine.GRID_COLOR_ACTIVE_FINE);
        };

        // Always start by resetting all three
        resetGrid(this.gridHorizontal);
        resetGrid(this.gridVerticalXZ);
        resetGrid(this.gridVerticalYZ);

        if (axis === 'x' || axis === 'y') {
            // X and Y axes draw on the floor (XY / horizontal) plane
            activateGrid(this.gridHorizontal);
        } else if (axis === 'z') {
            // Z axis draws vertically — highlight whichever vertical grid is visible
            if (this.gridVerticalXZ?.visible) activateGrid(this.gridVerticalXZ);
            if (this.gridVerticalYZ?.visible) activateGrid(this.gridVerticalYZ);
        }
        // null / 'f' → all grids remain default (already reset above)
    }

    public axesReferenceGroup!: THREE.Group;

    // ── Smooth pivot animation ───────────────────────────────────────────────────
    // When the user clicks an object, the orbit pivot glides from its current
    // position to the new target over several frames using exponential decay.
    private _pivotTarget: THREE.Vector3 | null = null;
    private _camPosTarget: THREE.Vector3 | null = null; // simultaneous camera position lerp
    private readonly _PIVOT_SPEED = 0.14; // fraction of remaining distance per frame

    public pivotTo(worldPoint: THREE.Vector3) {
        this._pivotTarget = worldPoint.clone();
    }

    /** Animated reset to the home isometric view looking at world origin.
     *  Camera glides to (10,10,10), orbit target glides to (0,0,0).
     *  camera.up is restored to (0,0,1) so X/Y/Z read correctly.
     */
    public resetView() {
        const HOME_CAM = new THREE.Vector3(10, 10, 10);
        const HOME_LOOK = new THREE.Vector3(0, 0, 0);
        this._camPosTarget = HOME_CAM;
        this._pivotTarget = HOME_LOOK;
        // Restore world-up immediately so the grid and axes look right during the animation
        this.camera.up.set(0, 0, 1);
    }

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
        this.initScene();
        this.initLights();
        this.initHelper();

        // Bind animation loop
        this.animate = this.animate.bind(this);
        requestAnimationFrame(this.animate);

        this.interactionManager = new InteractionManager(this);
    }

    private initScene() {
        this.scene = new THREE.Scene();
        // Keep background null so the CSS grid in App.vue shows through the alpha canvas
        // this.scene.background = new THREE.Color(0xf1f5f9);

        const aspect = this.canvas.clientWidth / this.canvas.clientHeight;
        this.camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 1000);
        this.camera.up.set(0, 0, 1);
        this.camera.position.set(10, 10, 10);
        this.camera.lookAt(0, 0, 0);

        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            alpha: true,
            antialias: true,
            logarithmicDepthBuffer: false,
        });
        // Set to absolute 100% of the parent container
        this.renderer.setSize(this.canvas.clientWidth, this.canvas.clientHeight);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        this.controls = new OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.05;
        this.controls.maxPolarAngle = Math.PI - 0.01; // allow full vertical orbit; our wheel handler clamps phi internally

        // Custom Mouse mapping per PRD
        this.controls.mouseButtons = {
            LEFT: undefined, // Free up left-click for pure Selection and Drawing
            MIDDLE: THREE.MOUSE.ROTATE, // Orbit
            RIGHT: THREE.MOUSE.PAN // Pan
        };

        this.controls.enableZoom = false; // Disable native zoom to strictly enforce Zoom-to-Cursor mathematically
        this.controls.touches = {
            ONE: undefined as any,   // Disable native single-touch; handled by InteractionManager
            TWO: undefined as any,   // Disable native two-touch; we handle it below
        };

        // ─── Blender-Identical Trackpad Gesture Handler ───────────────────────────
        // macOS sends trackpad events as WheelEvents with specific deltaMode semantics:
        //   • Pinch-to-zoom   → event.ctrlKey = true  (browser gesture interception)
        //   • Two-finger pan  → deltaX / deltaY without ctrlKey, no shiftKey
        //   • Shift+swipe     → shiftKey modifier (Blender: pan in 2D space)
        // Additionally we handle PointerEvents for full 2-finger pointer orbit via our own accumulator.
        // ─────────────────────────────────────────────────────────────────────────────────

        const getZoomTarget = (clientX: number, clientY: number): THREE.Vector3 | null => {
            const rect = this.canvas.getBoundingClientRect();
            const mouse = new THREE.Vector2(
                ((clientX - rect.left) / rect.width) * 2 - 1,
                -((clientY - rect.top) / rect.height) * 2 + 1,
            );
            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(mouse, this.camera);
            const plane = new THREE.Plane();
            const planeNormal = new THREE.Vector3()
                .subVectors(this.camera.position, this.controls.target)
                .normalize();
            plane.setFromNormalAndCoplanarPoint(planeNormal, this.controls.target);
            const targetPos = new THREE.Vector3();
            return raycaster.ray.intersectPlane(plane, targetPos) ? targetPos : null;
        };

        const zoomToward = (clientX: number, clientY: number, factor: number) => {
            const currentDist = this.camera.position.distanceTo(this.controls.target);
            const nextDist = currentDist * factor;
            if (nextDist < 0.5 || nextDist > 2000) return;
            const targetPos = getZoomTarget(clientX, clientY);
            if (!targetPos) return;
            const camOffset = this.camera.position.clone().sub(targetPos).multiplyScalar(factor);
            const tgtOffset = this.controls.target.clone().sub(targetPos).multiplyScalar(factor);
            this.camera.position.copy(targetPos).add(camOffset);
            this.controls.target.copy(targetPos).add(tgtOffset);
            this.controls.update();
        };

        this.renderer.domElement.addEventListener('wheel', (event: WheelEvent) => {
            event.preventDefault();

            // ── Pinch gesture (macOS sends ctrlKey=true for pinch) ──
            if (event.ctrlKey) {
                // Pinch zoom: deltaY is the scale delta (positive = pinch-in = zoom out)
                const zoomFactor = 1 + event.deltaY * 0.01;
                zoomToward(event.clientX, event.clientY, Math.max(0.8, Math.min(1.25, zoomFactor)));
                return;
            }

            // ── Shift + two-finger swipe → Pan (Blender: Shift + MMB drag) ──
            if (event.shiftKey) {
                const panSpeed = 0.005 * this.camera.position.distanceTo(this.controls.target);
                const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0);
                const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 1);
                const pan = right.multiplyScalar(-event.deltaX * panSpeed)
                    .add(up.multiplyScalar(event.deltaY * panSpeed));
                this.camera.position.add(pan);
                this.controls.target.add(pan);
                this.controls.update();
                return;
            }

            // ── Cmd/Meta + two-finger swipe → Lookaround (FPS first-person look) ──
            // Camera position is locked; only the view direction rotates in-place.
            if (event.metaKey || (event.altKey && !event.shiftKey && !event.ctrlKey)) {
                const lookSpeed = 0.003;

                // Direction vector from camera to current target
                const dir = this.controls.target.clone().sub(this.camera.position);
                const dist = dir.length();
                dir.normalize();

                // Horizontal: rotate around world Z (up axis)
                const horizQuat = new THREE.Quaternion().setFromAxisAngle(
                    new THREE.Vector3(0, 0, 1), -event.deltaX * lookSpeed
                );
                dir.applyQuaternion(horizQuat);

                // Vertical: rotate around camera's own right axis to prevent gimbal lock
                const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 0, 1)).normalize();
                const vertQuat = new THREE.Quaternion().setFromAxisAngle(
                    right, -event.deltaY * lookSpeed
                );
                dir.applyQuaternion(vertQuat);

                // Clamp vertical to prevent full flip (Z dot between -0.98 and 0.98)
                if (Math.abs(dir.z) > 0.98) {
                    dir.z = Math.sign(dir.z) * 0.98;
                    dir.normalize();
                }

                // Reconstruct target from fixed camera position + rotated direction
                const newTarget = this.camera.position.clone().add(dir.multiplyScalar(dist));
                this.controls.target.copy(newTarget);
                this.camera.lookAt(this.controls.target);
                this.controls.update();
                return;
            }

            // ── Scroll / two-finger swipe (no modifier) → Blender-style zoom + orbit ──
            // Blender rule: vertical scroll = zoom in/out toward cursor.
            //               horizontal-dominant swipe = orbit (turntable).
            //
            // We distinguish by comparing |deltaY| vs |deltaX|:
            //   • |deltaY| > |deltaX|  → zoom (dominant vertical motion)
            //   • |deltaX| > |deltaY|  → orbit horizontally
            //   • mixed (diagonal)     → zoom wins (matches Blender feel)
            //
            // Physical mouse wheel always has deltaX ≈ 0, so it always zooms.
            // Trackpad two-finger up/down → zooms; left/right → orbits.

            const absX = Math.abs(event.deltaX);
            const absY = Math.abs(event.deltaY);

            if (absY >= absX) {
                // ── Vertical scroll → Zoom toward cursor (like Blender scroll wheel) ──
                // Scale factor: larger steps for mouse wheel (big delta), smaller for trackpad.
                const pixelScale = event.deltaMode >= 1 ? 120 : 1; // normalise LINE/PAGE to px
                const normDelta = event.deltaY * pixelScale;
                // Map pixel delta to a smooth zoom factor.
                // ~3 px per step on trackpad → factor ≈ 1.009 per px → comfortable glide.
                // ~120 px per click on mouse → factor ≈ 1.09 per click.
                const zoomFactor = Math.exp(normDelta * 0.003);
                zoomToward(event.clientX, event.clientY, Math.max(0.5, Math.min(2.0, zoomFactor)));
                return;
            }

            // ── Horizontal-dominant swipe → Orbit around selection / scene ──
            // The pivot is controls.target, which is:
            //   • The selected object's bounding-box centre (set by pivotTo()),
            //   • World origin (0,0,0) when nothing is selected.
            const orbitSpeed = 0.005;

            const pivot = this.controls.target.clone();
            const offset = this.camera.position.clone().sub(pivot);

            const camUp = this.camera.up.clone().normalize();

            const quatH = new THREE.Quaternion().setFromAxisAngle(camUp, -event.deltaX * orbitSpeed);
            const quat = quatH; // vertical component is negligible in this branch

            offset.applyQuaternion(quat);
            this.camera.up.applyQuaternion(quat);

            this.camera.position.copy(pivot).add(offset);
            this.camera.lookAt(this.controls.target);
            this.controls.update();

        }, { passive: false });

        // ─── 3-Finger Swipe → Turntable Orbit (resets world-up orientation) ───────────
        // Tracks raw PointerEvents per finger. When exactly 3 fingers are moving,
        // applies a Z-up cylindrical turntable orbit (azimuth + elevation), gently
        // snapping camera.up back toward world Z so the scene feels "right-side up" again.
        const activePointers = new Map<number, { x: number; y: number }>();

        this.renderer.domElement.addEventListener('pointerdown', (e: PointerEvent) => {
            activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        });

        this.renderer.domElement.addEventListener('pointerup', (e: PointerEvent) => {
            activePointers.delete(e.pointerId);
        });

        this.renderer.domElement.addEventListener('pointercancel', (e: PointerEvent) => {
            activePointers.delete(e.pointerId);
        });

        this.renderer.domElement.addEventListener('pointermove', (e: PointerEvent) => {
            if (!activePointers.has(e.pointerId)) return;

            const prev = activePointers.get(e.pointerId)!;
            const deltaX = e.clientX - prev.x;
            const deltaY = e.clientY - prev.y;
            activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

            // Only act when exactly 3 fingers are active
            if (activePointers.size !== 3) return;

            // ── Z-up cylindrical turntable math ──────────────────────────────────
            // Decomposes offset into (azimuth around Z) + (elevation above XY plane)
            const orbitSpeed = 0.008;
            const offset = this.camera.position.clone().sub(this.controls.target);
            const radius = offset.length();

            // Current azimuth (horizontal angle around Z axis)
            let azimuth = Math.atan2(offset.y, offset.x);
            // Current elevation (vertical angle above XY plane)
            let elevation = Math.atan2(offset.z, Math.sqrt(offset.x ** 2 + offset.y ** 2));

            azimuth -= deltaX * orbitSpeed;
            elevation += deltaY * orbitSpeed; // note: + because screen Y is inverted
            // Clamp elevation so camera never goes past zenith/nadir
            elevation = Math.max(-Math.PI / 2 + 0.02, Math.min(Math.PI / 2 - 0.02, elevation));

            // Rebuild offset from cylindrical coords
            const cosEl = Math.cos(elevation);
            offset.set(
                radius * cosEl * Math.cos(azimuth),
                radius * cosEl * Math.sin(azimuth),
                radius * Math.sin(elevation),
            );

            // Gently snap camera.up back toward world Z while orbiting
            this.camera.up.lerp(new THREE.Vector3(0, 0, 1), 0.15).normalize();

            this.camera.position.copy(this.controls.target).add(offset);
            this.camera.lookAt(this.controls.target);
            this.controls.update();
        });

        this.transformControl = new TransformControls(this.camera, this.renderer.domElement);
        this.transformControl.addEventListener('dragging-changed', (event: any) => {
            this.controls.enabled = !event.value;
            this.interactionManager.setJustDraggedGizmo(!!event.value);
        });
        this.scene.add(this.transformControl as any);

        // Handle Window Resize via Observer on the container instead of global window
        this.resizeObserver = new ResizeObserver((entries) => {
            for (const entry of entries) {
                const { width, height } = entry.contentRect;
                this.camera.aspect = width / height;
                this.camera.updateProjectionMatrix();
                this.renderer.setSize(width, height);
            }
        });
        // Since canvas is 100% width/height of parent, we observe the parent container
        if (this.canvas.parentElement) {
            this.resizeObserver.observe(this.canvas.parentElement);
        }
    }

    private initLights() {
        const ambLight = new THREE.AmbientLight(0xffffff, 0.4);
        this.scene.add(ambLight);

        const dirLight = new THREE.DirectionalLight(0xffffff, 0.7);
        dirLight.position.set(10, 20, 10);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.width = 1024;
        dirLight.shadow.mapSize.height = 1024;
        dirLight.shadow.bias = -0.001;
        this.scene.add(dirLight);

        const fillLight = new THREE.DirectionalLight(0xffffff, 0.3);
        fillLight.position.set(-10, 10, -10);
        this.scene.add(fillLight);
    }

    private initHelper() {
        // ─── GridHelper-based grids ─────────────────────────────────────────────────
        // Two-layer grid: fine (1-unit cells) + coarse (10-unit cells) overlaid,
        // spanning a large area so the space feels open and infinite.

        const FINE_SIZE = 500;   // world-unit extent
        const FINE_DIVS = 500;   // 1 unit per cell
        const COARSE_SIZE = 500;
        const COARSE_DIVS = 50;   // 10 units per cell

        // Fine grid colours  (subtle, background reference)
        const COLOR_FINE_MAIN = 0xb8ccdc;
        const COLOR_FINE_LINE = 0xd0dfec;

        // Coarse grid colours (stronger, readable from distance)
        const COLOR_COARSE_MAIN = 0x7aa5c0;
        const COLOR_COARSE_LINE = 0x92bad4;

        const applyGridOpacity = (grid: THREE.GridHelper, opacity: number) => {
            const mat = grid.material as THREE.LineBasicMaterial | THREE.LineBasicMaterial[];
            const mats = Array.isArray(mat) ? mat : [mat];
            mats.forEach(m => { m.transparent = true; m.opacity = opacity; });
        };

        // ── Horizontal ground grid: XY plane (Z-up) ────────────────────────────────
        // Fine layer
        const hFine = new THREE.GridHelper(FINE_SIZE, FINE_DIVS, COLOR_FINE_MAIN, COLOR_FINE_LINE);
        hFine.rotation.x = Math.PI / 2;
        hFine.position.z = 0;
        applyGridOpacity(hFine, 0.55);
        this.scene.add(hFine);

        // Coarse layer (rendered on top, slightly higher z-offset to avoid z-fighting)
        const hCoarse = new THREE.GridHelper(COARSE_SIZE, COARSE_DIVS, COLOR_COARSE_MAIN, COLOR_COARSE_LINE);
        hCoarse.rotation.x = Math.PI / 2;
        hCoarse.position.z = 0.001; // tiny offset avoids z-fighting with fine grid
        applyGridOpacity(hCoarse, 0.85);
        this.scene.add(hCoarse);

        // Expose as the "active" horizontal grid (used by highlightActiveGrid)
        this.gridHorizontal = hCoarse as any;

        // ── Vertical grid: XZ plane (back wall, Y = 0) ────────────────────────────
        const vXZFine = new THREE.GridHelper(FINE_SIZE, FINE_DIVS, COLOR_FINE_MAIN, COLOR_FINE_LINE);
        vXZFine.position.y = 0;
        applyGridOpacity(vXZFine, 0.3);
        vXZFine.visible = false;
        this.scene.add(vXZFine);

        const vXZCoarse = new THREE.GridHelper(COARSE_SIZE, COARSE_DIVS, COLOR_COARSE_MAIN, COLOR_COARSE_LINE);
        vXZCoarse.position.y = -0.001;
        applyGridOpacity(vXZCoarse, 0.55);
        vXZCoarse.visible = false;
        this.scene.add(vXZCoarse);

        this.gridVerticalXZ = vXZCoarse as any;

        // ── Vertical grid: YZ plane (side wall, X = 0) ────────────────────────────
        const vYZFine = new THREE.GridHelper(FINE_SIZE, FINE_DIVS, COLOR_FINE_MAIN, COLOR_FINE_LINE);
        vYZFine.rotation.z = Math.PI / 2;
        vYZFine.position.x = 0;
        applyGridOpacity(vYZFine, 0.3);
        vYZFine.visible = false;
        this.scene.add(vYZFine);

        const vYZCoarse = new THREE.GridHelper(COARSE_SIZE, COARSE_DIVS, COLOR_COARSE_MAIN, COLOR_COARSE_LINE);
        vYZCoarse.rotation.z = Math.PI / 2;
        vYZCoarse.position.x = -0.001;
        applyGridOpacity(vYZCoarse, 0.55);
        vYZCoarse.visible = false;
        this.scene.add(vYZCoarse);

        this.gridVerticalYZ = vYZCoarse as any;

        // Also toggle the fine layers together with the coarse when keys are pressed.
        // We store them on userData so InteractionManager can reach them if needed.
        (this.gridVerticalXZ as any).userData.fineLayer = vXZFine;
        (this.gridVerticalYZ as any).userData.fineLayer = vYZFine;
        (this.gridHorizontal as any).userData.fineLayer = hFine;


        // Core axes reference indicators logic
        this.axesReferenceGroup = new THREE.Group();
        this.axesReferenceGroup.add(new THREE.AxesHelper(10));
        const createAxisLabel = (text: string, color: string, pos: THREE.Vector3) => {
            const canvas = document.createElement('canvas');
            canvas.width = 64;
            canvas.height = 64;
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.fillStyle = color;
                ctx.font = 'bold 48px sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(text, 32, 32);
            }
            const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false, sizeAttenuation: false });
            const sprite = new THREE.Sprite(mat);
            sprite.position.copy(pos);
            sprite.scale.set(0.04, 0.04, 1);
            return sprite;
        };
        this.axesReferenceGroup.add(createAxisLabel('X', '#ff4444', new THREE.Vector3(12, 0, 0)));
        this.axesReferenceGroup.add(createAxisLabel('Y', '#44ff44', new THREE.Vector3(0, 12, 0)));
        this.axesReferenceGroup.add(createAxisLabel('Z', '#4444ff', new THREE.Vector3(0, 0, 12)));
        this.scene.add(this.axesReferenceGroup);
    }

    private animate() {
        requestAnimationFrame(this.animate);

        // ── Smooth pivot lerp ─────────────────────────────────────────────────
        if (this._pivotTarget) {
            const dist = this.controls.target.distanceTo(this._pivotTarget);
            if (dist < 0.001) {
                this.controls.target.copy(this._pivotTarget);
                this._pivotTarget = null;
            } else {
                // Exponential decay: move a fixed fraction of the remaining gap each frame.
                const delta = this._pivotTarget.clone().sub(this.controls.target).multiplyScalar(this._PIVOT_SPEED);
                this.controls.target.add(delta);
                // Only translate camera with pivot when we are NOT also animating camera position
                if (!this._camPosTarget) this.camera.position.add(delta);
            }
        }

        // ── Smooth camera-position lerp (used by resetView) ───────────────────
        if (this._camPosTarget) {
            const dist = this.camera.position.distanceTo(this._camPosTarget);
            if (dist < 0.001) {
                this.camera.position.copy(this._camPosTarget);
                this._camPosTarget = null;
            } else {
                const delta = this._camPosTarget.clone().sub(this.camera.position).multiplyScalar(this._PIVOT_SPEED);
                this.camera.position.add(delta);
            }
            this.camera.lookAt(this.controls.target);
        }

        this.controls.update();




        if (this.interactionManager) this.interactionManager.update();
        animateFlowIndicators();
        this.renderer.render(this.scene, this.camera);
    }

    public dispose() {
        this.interactionManager.dispose();
        this.resizeObserver.disconnect();
        this.renderer.dispose();
    }
}
