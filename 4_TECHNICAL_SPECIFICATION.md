# Technical Specification: Plumber MEP Prototype

## 1. System Architecture
The application runs entirely client-side as a Single Page Application (SPA). It uses no build step (Zero-Build) to maximize development velocity and align with the "Single-File Integrity" deployment goal.

### Technology Stack
- **HTML/CSS:** Structure and absolute-positioned UI overlays with an Excalidraw-like aesthetic (floating toolbars, rounded panels, soft shadows). The bottom properties panel uses an inline row layout to consolidate axis toggles, length displays, and a color selection palette. Status hints hover as floating pills above the layout.
- **JavaScript (ES6):** Core application logic, event listeners, and state management natively embedded.
- **Three.js (v160+):** Core 3D engine, imported directly via ESM from `unpkg.com`.
- **Lucide Icons:** Used directly via `.createIcons()` for minimalist vector tools (Select, Draw, Move, Undo, Redo).

### File Structure
```
plumber/
│
├── index.html       # The single source of truth containing HTML structure, UI overlays, CSS, and Three.js application logic.
├── Makefile         # Dev server initialization command `make plumber.dev` over port 2300.
├── *.md             # Documentation (PRD, Technical Spec, Test Scenarios).
```

## 2. Three.js Scene & Environment
- **Renderer:** `THREE.WebGLRenderer` configured with `antialias: true` for smooth pipe edges. Appended directly to `document.body`.
- **Camera:** `THREE.PerspectiveCamera(75, window.innerWidth/window.innerHeight, 0.1, 1000)`. Positioned at `[0, 10, 10]` looking at `[0, 0, 0]`.
- **Scene:** `THREE.Scene()`. Background color set to a neutral off-white or light gray (e.g., `#f0f0f0`).
- **Lighting:** 
  - `THREE.AmbientLight(0xffffff, 0.6)` for global illumination.
  - `THREE.DirectionalLight(0xffffff, 0.8)` cast from `[10, 20, 10]` for material shading.
- **GridHelper (Dynamic Scale Floor):** `THREE.GridHelper(50, 50)`, continuously repositioned seamlessly locking conceptually to integer bounds of `Math.round(camera.position)` within `animate()`. This mathematically preserves infinite optical boundaries without crippling WebGL memory.
- **Controls:** `OrbitControls` imported from Three.js examples to handle panning, zooming, and orbital tracking.

## 3. Entity Component Architecture (The "Blender" Approach)
To support massive MEP networks practically without generating monolithic, hard-to-edit meshes, Plumber handles data through a hierarchical graph natively:

### 3.1 Pipeline Architecture
- **Vertices (Joint Data-Blocks):** Fundamentally tracked via `Vector3` coordinates and represented physically by `THREE.SphereGeometry()`.
- **Edges (Segment Lines):** Connect vertices directionally using `THREE.CylinderGeometry()`.
- **Dependency Pipeline (THREE.Group):** Assembled within dynamic `Group` instances, the system allows iterating over joints easily. Moving a vertex updates its `Vector3`, triggering an immediate `.lookAt()`, scale, and translation cascade across connected edge meshes ensuring structurally tight plumbing.

### 3.2 Extrudable Structural Architecture
To provide contextual obstacles and boundaries (walls, floors), the system employs manipulable architectural primitives governed by the same hierarchical philosophy:
- **Base Primitive (The Extrudable Box):** Initiated as a standard `THREE.BoxGeometry`. Structural geometry is maintained natively via `THREE.BufferGeometry` attributes (positions, normals, indices).
- **Sub-Object Selection Modes (1, 2, 3):** To emulate SketchUp and Blender editing, raycasting interprets hits at specific topological levels depending on the active sub-selection mode (`1` for Vertex, `2` for Edge, `3` for Face):
  - **Vertex Selection:** Generates `THREE.Points` wrappers for precise corner hit detection.
  - **Edge Selection:** Uses `THREE.LineSegments` boundaries to identify and highlight active edges.
  - **Face Selection:** Computes intersections against underlying index groups to determine the specific 2D polygon selected by the user.
- **Wireframe & Sub-element Visualization:** When structural meshes enter Edit Mode, `THREE.LineSegments` or `EdgesGeometry` immediately instantiate visual wireframe overlays globally on the actively edited mesh.
- **Face Separation & Extrusion Logic (Push/Pull):**
  - **Separation:** A user can slice a Face loose from the parent mesh, converting its specific vertex indices into a discrete flat 2D `THREE.Mesh` capable of independent routing or serving as a thin boundary.
  - **Extrusion Math:** When a selected face is "pulled", its normal vector determines the extrusion axis. As the face translates along the normal via mouse delta, the underlying array buffer dynamically recalculates, generating the bridging side-wall triangles necessary to connect the original core geometry to the newly offset outer boundary. This forms consistent, valid volumetric structures without relying on heavy external Boolean CSG operations.

## 4. Data Flow & Interaction Logic (Raycasting)
The core challenge is translating a 2D mouse click into a 3D coordinate precisely targeting snapping, grid arrays, or structural features.

### 4.1 Raycaster Implementation
An invisible, mathematical plane (`new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)`) evaluates general clicks. 
When operations intersect:
1. Mouse coordinates are normalized to `[-1, 1]`.
2. `THREE.Raycaster.setFromCamera()` projects limits.
3. `.intersectPlane()` identifies raw space coordinates.
4. `.intersectObjects(drawState.allPipes, true)` evaluates precise hits directly against generated physical pipes, identifying selection boundaries natively.

### 4.2 Grid Snapping & Connectivity
Before finalizing the 3D interaction coordinate:
1. `x`, `y`, and `z` values structurally snap via Math boundary constraints.
2. **Proximity Check:** If drawing near the terminus of an existing pipeline block (`< 1.0` units threshold), the system dynamically binds the routing vertex, seamlessly joining disconnected sub-components.

## 5. Drawing Engine & View States
### 5.1 Continuous Dimensional Pipelining
Drawing creates `activePipe` geometry arrays seamlessly.
1. Spherical ball-joints instantiate perfectly flush 90-degree elbows, 45-degree sweeps, or arbitrary diagonals globally without recomputing geometric limits.
2. Standard straight segments link nodes rapidly holding fixed Z-axis lengths aligned dynamically.
3. **Numeric Injection buffer:** Typing keystrokes captures numeric input parameters. Applying `Enter` normalizes `activeAxis` directionality vectors specifically generated across limits, forcibly establishing exactly typed distances iteratively without moving the mouse.

### 5.2 Dynamic View / Edit Scaling
Applying a simple, fast approach bypassing complex topological rendering limits, the system tracks specific active component selections inside the `animate()` loop:
- **View Mode (Thick):** Normal view, standard sizes (e.g., standard radii applied, 100% thick pipes). Single-clicked groups apply soft emissive opacity pulsing.
- **Edit Mode (Wireframe):** Triggered when a granular internal vertex/edge is precisely hit via double-click. The pipeline `.scale.set()` rapidly drops edges to `0.05` diameter and vertices to `0.3`, pulling a massive rendering back into clear, distinct dots and structural links natively revealing the dependency architecture underneath.

## 6. State Persistence & Serialization
- **LocalStorage:** Lightweight caching operates on structural limits.
- **Serialization Mapping:** Saving state parses all current `THREE.Group` meshes, extracts their foundational `sourcePoints` vectors into plain objects mapping customized painted colors and specialized internal geometry injections. 
- **Restoration Generation:** Rebuilding the site loops through cached vectors, passing lists backward into standard geometric generators restoring exact architectural representations securely over client cycles without needing WebSockets or traditional database persistence.

## 7. Granular Undo Stack
- `drawState.points` array operates natively as an interaction stack. Pressing `Ctrl+Z` during active geometry plotting executes `.pop()`, dropping the final raw endpoint coordinate natively, then instantaneously rebuilding the temporary pipeline geometry stack across surviving segments. This effectively generates a non-destructive undo feature protecting previous work without enforcing hard resets.

## 8. Network Cleaving Algorithm
- If a user deletes an internal point within a single contiguous pipeline block `THREE.Group`, the deletion handler mathematically excludes those target indexes, dynamically reading the surviving `Vector3` array chunks, and systematically reconstructing them as totally separate, structurally isolated `THREE.Group` arrays sequentially. This solves the "T-Junction" split functionality via logical slicing rather than highly complex and bloated external WASM CSG binary dependencies.
