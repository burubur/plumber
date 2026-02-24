import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { InteractionManager } from './InteractionManager';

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

    public axesReferenceGroup!: THREE.Group;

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
        // Transparent background so CSS grid is visible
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

            // ── Two-finger swipe (no modifier) → Trackball Orbit ──
            // True trackball: rotation axis is derived from the swipe direction on screen,
            // the camera's up vector rotates with the motion → no fixed pole, no flipping.
            const orbitSpeed = 0.005;
            const offset = this.camera.position.clone().sub(this.controls.target);

            // Camera's own right and up axes in world space
            const camRight = new THREE.Vector3().setFromMatrixColumn(this.camera.matrix, 0).normalize();
            const camUp = this.camera.up.clone().normalize();

            // Horizontal swipe → rotate around camera's current up axis
            const quatH = new THREE.Quaternion().setFromAxisAngle(camUp, -event.deltaX * orbitSpeed);
            // Vertical swipe → rotate around camera's current right axis
            const quatV = new THREE.Quaternion().setFromAxisAngle(camRight, -event.deltaY * orbitSpeed);

            // Combine: apply horizontal first, then vertical
            const quat = quatH.multiply(quatV);

            // Rotate the offset (camera position relative to target)
            offset.applyQuaternion(quat);
            // Rotate camera.up so the horizon stays intact as camera rolls
            this.camera.up.applyQuaternion(quat);

            this.camera.position.copy(this.controls.target).add(offset);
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
        const size = 2000;
        const divisions = 2000;

        this.gridHorizontal = new THREE.GridHelper(size, divisions, 0x4b6a8a, 0x8fafc8);
        this.gridHorizontal.rotation.x = Math.PI / 2;
        (this.gridHorizontal.material as THREE.Material).transparent = true;
        (this.gridHorizontal.material as THREE.Material).opacity = 0.75;
        this.scene.add(this.gridHorizontal);

        this.gridVerticalXZ = new THREE.GridHelper(size, divisions, 0x4b6a8a, 0x8fafc8);
        (this.gridVerticalXZ.material as THREE.Material).transparent = true;
        (this.gridVerticalXZ.material as THREE.Material).opacity = 0.18;
        this.scene.add(this.gridVerticalXZ);

        this.gridVerticalYZ = new THREE.GridHelper(size, divisions, 0x4b6a8a, 0x8fafc8);
        this.gridVerticalYZ.rotation.z = Math.PI / 2;
        (this.gridVerticalYZ.material as THREE.Material).transparent = true;
        (this.gridVerticalYZ.material as THREE.Material).opacity = 0.18;
        this.scene.add(this.gridVerticalYZ);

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
        this.controls.update();

        // Snap infinite grids mapping safely behind camera incrementally
        if (this.gridHorizontal && this.camera) {
            this.gridHorizontal.position.x = Math.round(this.camera.position.x);
            this.gridHorizontal.position.y = Math.round(this.camera.position.y);

            this.gridVerticalXZ.position.x = Math.round(this.camera.position.x);
            this.gridVerticalXZ.position.z = Math.round(this.camera.position.z);

            this.gridVerticalYZ.position.y = Math.round(this.camera.position.y);
            this.gridVerticalYZ.position.z = Math.round(this.camera.position.z);
        }

        if (this.interactionManager) this.interactionManager.update();
        this.renderer.render(this.scene, this.camera);
    }

    public dispose() {
        this.interactionManager.dispose();
        this.resizeObserver.disconnect();
        this.renderer.dispose();
    }
}
