# Technical Specification: Plumber (30-Minute Prototype)

## 1. System Architecture
The application runs entirely client-side as a Single Page Application (SPA). It uses no build step (Zero-Build) to maximize development velocity for the 30-minute timebox. 

### Technology Stack
- **HTML/CSS:** Structure and absolute-positioned UI overlays with an Excalidraw-like aesthetic (floating toolbars, rounded panels, soft shadows). The bottom properties panel uses an inline row layout to consolidate axis toggles, length displays, and a color selection palette (supporting 6 colors including Solid Black). Status hints hover as floating pills above the layout.
- **JavaScript (ES6):** Core application logic, event listeners, and state management.
- **Three.js (v160+):** Core 3D engine, imported directly via ESM from `unpkg.com`.
- **Lucide Icons:** Used directly via `.createIcons()` for minimalist vector tools (Select, Draw, Undo, Redo, Clear).

### File Structure
```
plumber/
│
├── index.html       # Entry point, HTML structure, UI overlay, and CSS module imports.
├── styles.css       # Minimal reset, canvas sizing, and UI styling.
└── app.js           # Three.js initialization, rendering loop, and interaction logic.
```

## 2. Three.js Scene Initialization
- **Renderer:** `THREE.WebGLRenderer` configured with `antialias: true` for smooth pipe edges. Appended directly to `document.body`.
- **Camera:** `THREE.PerspectiveCamera(75, window.innerWidth/window.innerHeight, 0.1, 1000)`. Positioned at `[0, 10, 10]` looking at `[0, 0, 0]`.
- **Scene:** `THREE.Scene()`. Background color set to a neutral off-white or light gray (e.g., `#f0f0f0`).
- **Lighting:** 
  - `THREE.AmbientLight(0xffffff, 0.6)` for global illumination.
  - `THREE.DirectionalLight(0xffffff, 0.8)` cast from `[10, 20, 10]` for material shading.
- **Helpers:** `THREE.GridHelper(50, 50)` centered at origin to represent the building floor.
- **Controls:** `OrbitControls` imported from Three.js examples to handle camera manipulation natively.

## 3. Data Flow & Interaction Logic (Raycasting)
The core challenge is translating a 2D mouse click into a 3D coordinate on the GridHelper's plane.

### 3.1 State Management
A simple Javascript object holds the drawing state:
```javascript
const drawState = {
    isActive: false,       // Is placing the first point or second?
    points: [],            // Array of THREE.Vector3 for the current pipe path
    tempMarker: null,      // THREE.Mesh (Sphere) indicating the first click
    activePipe: null       // THREE.Mesh representing the multi-segment pipe
};
```
Additionally, an `appMode` global variable securely locks all Draw-specific intersections if not equal to `'draw'`, freeing up interactions for future Select manipulations.
An array `const sceneObjects = []` is maintained to track created pipes and markers for easy clearing.

- **Persistence Layer:** A lightweight auto-save mechanism captures the application state on every action (add, undo, redo, clear). The active pipeline geometries' `sourcePoints` vectors are serialized into vanilla JSON and cached into the browser via `localStorage.setItem('plumber_prototype_state', ...)`.
- **Restoration:** When the application runs, it immediately checks `localStorage`. If a cache exists, it deserializes the array, builds standard `THREE.Vector3` objects from the raw coordinates, reconstructs the `THREE.Group` meshes using `createStraightPipeMesh`, and seeds `actionHistory[0]` so the user's workspace is seamlessly restored across tabs and reloads without needing an external database.

### 3.2 Grid Snapping & Connectivity
Before finalizing the 3D raycaster intersection point:
1. The x and z coordinates are rounded (`Math.round()`) to align with the integers of the `GridHelper`. For the initial point (Point A), the system supports manual coordinate mapping to establish a specific vertical elevation (Z-axis conceptually, mapped to Three.js Y-axis) to start drawing in the air or underground, rather than always locking to the `0` ground plane.
2. Proximity Check: If the new point is within a tolerance (e.g., `< 1.0` units) of the last point in an existing path, it "snaps" to continue that existing connection.

### 3.2 Raycaster Implementation
An invisible, mathematical plane (`new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)`) is created at `y=0`. 
When the `pointerdown` event fires:
1. Mouse coordinates (`event.clientX`, `event.clientY`) are normalized to `[-1, 1]`.
2. `THREE.Raycaster.setFromCamera()` is invoked.
3. `raycaster.ray.intersectPlane()` calculates the exact `Vector3` intersection on the hypothetical floor plane.

### 3.4 Pipe Mesh Generation Engine (Rigid Segments)
Upon clicking and finalizing a coordinate, it is pushed to `drawState.points`:
1. The CatmullRomCurve3 generator was completely replaced with a custom `createStraightPipeMesh` algorithm.
2. The logic iterates through `drawState.points` to instantiate a `THREE.Group()`. 
3. At every coordinate node, a perfectly round joint is plotted using `THREE.SphereGeometry(radius)`. This spherical ball-joint algorithm technically fulfills the visual space for all angular routes seamlessly, providing native intersection geometries for both **90-degree elbows** and **45-degree elbows** natively across any chosen diagonal without requesting complex custom meshes or direction recalculations.
4. Between every consecutive pair of points, a discrete straight pipe segment is generated using `THREE.CylinderGeometry()`. The segment is manually rotated (`.rotateX(Math.PI/2)`), scaled on the Z-axis to fit the exact segment distance, and explicitly oriented using `.lookAt(p2)` toward the next point.
5. This rigidly guarantees exactly straight pipelines for arbitrary constraints on X, Y, and Z. 
6. If `drawState.activePipe` exists, its nested group geometries are safely destroyed recursively using a `disposePipeMesh(pipeGroup)` utility before replacement.

### 3.5 Interaction & Constraints (Keybinds)
- **Axis Locking & Free Routing:** `Event.key` listeners hook onto `X`, `Y`, `Z`, and `F`. The system binds these to an `activeAxis` state variable, changing how `raycaster.ray.intersectPlane` executes projection locks. If `F` is selected, the application bypasses explicit horizontal constraints over X and Z coordinates, allowing the user to map distinct diagonal routes across the ground plane dynamically.
- **Manual Length Keying (Numeric Input):** When in `draw` mode mid-routing, standard numerals (`0`-`9`), dashes (`-`), decimals (`.`), and `Backspace` are captured into an ephemeral string `lengthBuffer`. When the user strikes `Enter`, `parseFloat()` verifies the numerical value. The math infers the current geometric vector using `.sub()` across the nearest dynamically cached intersection and the preceding segment anchor. Taking that active `Vector3`, we `.normalize()` constraints to a directional arrow and mathematically inject a node strictly scaled (`.multiplyScalar(val)`) exactly at the length typed by the user. If the cursor distance is perfectly `0` length relative to the camera inferring standard active locks, directionality drops to strictly lock axis inference rules (`drawState.activeAxis`).
- **UI Synchronization:** A custom DOM panel (`div.axis-panel`) maps to the `activeAxis` via a JavaScript function `updateAxisUI()`. When the active axis changes, corresponding `.axis-badge` elements gain or shed an `.active` CSS class providing instant visual feedback. Additionally, a custom-colored `THREE.AxesHelper` instance visually displays XYZ axes in the scene modeled after SketchUp's standard behavior (Red = X, Green = Y/Depth, Blue = Z/Vertical). Internally, the Raycaster maps the UI Depth (Y) to Three's internal `Z`, and the UI Vertical (Z) to Three's internal `Y`. To ensure unambiguous reading without requiring explicit external font loading, `THREE.Sprite` meshes are instantiated mapping a `THREE.CanvasTexture` powered by dynamically written textual Canvas contexts; placing floating `+x`, `+y`, and `+z` text blocks over the 3D axis extremes tracking both dimension and spatial polarity.
- **Aborting (Escape):** If the user presses `Escape` while currently tracking a ghost pipe or mid-generation, a `finalizeCurrentPipe()` routine runs. This terminates the active pipe sequence safely at the current location without losing progress, strips limits out of the active scene stack, clears `tempMarker` limits, and sets the system back to "Ready".
- **Selection Mode & Deletion:** The user can switch to Selection Mode via the UI or by pressing `Spacebar`, suspending drawing. Left-clicking a pipe fires a raycaster against all generated pipe group children to identify selection. When selected, a `highlightPipe` state is triggered not by emissive color overriding, but by leveraging the render loop (`animate()`) to smoothly pulse the pipe's existing material `opacity` between `50%` and `100%` using `Math.sin()`. The user can press `Backspace` or `Delete` to completely dispose of the mesh and remove it from `drawState.allPipes`.
- **Mode Switching:** Drawing mode (`P`) and Selection mode (`Spacebar`) establish logical locks to prevent overlapping interactions. Pressing any axis routing key (`X`, `Y`, `Z`, `F`) will instantaneously jump the application back into Drawing mode to maintain pipelining velocity.

## 4. Edge Cases & Constraints
- **Window Resizing:** A `resize` event listener must update the camera aspect ratio (`camera.aspect`), projection matrix (`camera.updateProjectionMatrix()`), and renderer size (`renderer.setSize()`).
- **Control Interference:** Clicks intended for UI buttons (like "Clear") must `stopPropagation()` to prevent the raycaster from interpreting them as 3D canvas clicks.

## 5. Security & Performance (Rugged Mandate)
- **Memory Leaks:** The "Clear" function must properly iterate over `sceneObjects`, calling `.dispose()` on both the `geometry` and the `material` before removing the mesh from the scene to prevent WebGL memory leaks.
