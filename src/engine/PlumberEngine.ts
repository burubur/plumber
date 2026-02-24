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
        this.controls.maxPolarAngle = Math.PI / 2; // don't go below ground

        // Custom Mouse mapping per PRD
        this.controls.mouseButtons = {
            LEFT: undefined, // Free up left-click for pure Selection and Drawing
            MIDDLE: THREE.MOUSE.ROTATE, // Orbit
            RIGHT: THREE.MOUSE.PAN // Pan
        };

        this.controls.enableZoom = false; // Disable native zoom to strictly enforce Zoom-to-Cursor mathematically

        this.renderer.domElement.addEventListener('wheel', (event: WheelEvent) => {
            event.preventDefault();

            const rect = this.canvas.getBoundingClientRect();
            const mouse = new THREE.Vector2(
                ((event.clientX - rect.left) / rect.width) * 2 - 1,
                -((event.clientY - rect.top) / rect.height) * 2 + 1
            );

            const raycaster = new THREE.Raycaster();
            raycaster.setFromCamera(mouse, this.camera);

            const plane = new THREE.Plane();
            // Create a plane facing the camera, passing through the current orbit target
            const planeNormal = new THREE.Vector3().subVectors(this.camera.position, this.controls.target).normalize();
            plane.setFromNormalAndCoplanarPoint(planeNormal, this.controls.target);

            const targetPos = new THREE.Vector3();
            raycaster.ray.intersectPlane(plane, targetPos);

            if (targetPos) {
                const zoomFactor = event.deltaY > 0 ? 1.15 : 0.85; // 15% scaling per tick

                const currentDist = this.camera.position.distanceTo(this.controls.target);
                const nextDist = currentDist * zoomFactor;

                // Prevent extreme zooming clipping bounds
                if (nextDist < 0.5 || nextDist > 2000) return;

                // Vector from the hovered intersect back to camera and target
                const camOffset = this.camera.position.clone().sub(targetPos);
                const targetOffset = this.controls.target.clone().sub(targetPos);

                camOffset.multiplyScalar(zoomFactor);
                targetOffset.multiplyScalar(zoomFactor);

                this.camera.position.copy(targetPos).add(camOffset);
                this.controls.target.copy(targetPos).add(targetOffset);

                this.controls.update();
            }
        }, { passive: false });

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

        this.gridHorizontal = new THREE.GridHelper(size, divisions, 0x94a3b8, 0xcbd5e1);
        this.gridHorizontal.rotation.x = Math.PI / 2;
        (this.gridHorizontal.material as THREE.Material).transparent = true;
        (this.gridHorizontal.material as THREE.Material).opacity = 0.5;
        this.scene.add(this.gridHorizontal);

        this.gridVerticalXZ = new THREE.GridHelper(size, divisions, 0x94a3b8, 0xcbd5e1);
        (this.gridVerticalXZ.material as THREE.Material).transparent = true;
        (this.gridVerticalXZ.material as THREE.Material).opacity = 0.08;
        this.scene.add(this.gridVerticalXZ);

        this.gridVerticalYZ = new THREE.GridHelper(size, divisions, 0x94a3b8, 0xcbd5e1);
        this.gridVerticalYZ.rotation.z = Math.PI / 2;
        (this.gridVerticalYZ.material as THREE.Material).transparent = true;
        (this.gridVerticalYZ.material as THREE.Material).opacity = 0.08;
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
