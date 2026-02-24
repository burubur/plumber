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
    public gridVerticalXY!: THREE.GridHelper;
    public gridVerticalYZ!: THREE.GridHelper;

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
        (this.gridHorizontal.material as THREE.Material).transparent = true;
        (this.gridHorizontal.material as THREE.Material).opacity = 0.5;
        this.scene.add(this.gridHorizontal);

        this.gridVerticalXY = new THREE.GridHelper(size, divisions, 0x94a3b8, 0xcbd5e1);
        this.gridVerticalXY.rotation.x = Math.PI / 2;
        (this.gridVerticalXY.material as THREE.Material).transparent = true;
        (this.gridVerticalXY.material as THREE.Material).opacity = 0.08;
        this.scene.add(this.gridVerticalXY);

        this.gridVerticalYZ = new THREE.GridHelper(size, divisions, 0x94a3b8, 0xcbd5e1);
        this.gridVerticalYZ.rotation.z = Math.PI / 2;
        (this.gridVerticalYZ.material as THREE.Material).transparent = true;
        (this.gridVerticalYZ.material as THREE.Material).opacity = 0.08;
        this.scene.add(this.gridVerticalYZ);
    }

    private animate() {
        requestAnimationFrame(this.animate);
        this.controls.update();

        // Snap infinite grids mapping safely behind camera incrementally
        if (this.gridHorizontal && this.camera) {
            this.gridHorizontal.position.x = Math.round(this.camera.position.x);
            this.gridHorizontal.position.z = Math.round(this.camera.position.z);

            this.gridVerticalXY.position.x = Math.round(this.camera.position.x);
            this.gridVerticalXY.position.y = Math.round(this.camera.position.y);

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
