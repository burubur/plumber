# Technical Requirements Document: Plumber (30-Minute Prototype)

**Architecture Philosophy:**
To hit a strict 30-minute timebox, Plumber will be developed as a hyper-lightweight, Zero-Build web prototype. It will bypass complex frontend frameworks and bundlers in favor of vanilla web technologies and CDN-imported 3D libraries. All focus is on the core mechanic: clicking to route a 3D pipe.

## Core Stack
- **Platform:** Modern Web Browser (Chrome/Safari)
- **Language:** HTML5, Vanilla JavaScript (ES6+), Vanilla CSS
- **3D Engine:** `Three.js` (loaded via unpkg/CDN)
- **Math/Geometry:** Three.js built-in `TubeGeometry` and `Vector3` math
- **No-Build System:** No Webpack, no Vite, no npm install. Just an `index.html` and `app.js` drop-in.

## System Components

### 1. The 3D Canvas / Scene Setup
- **Mechanism:** Initializes a Three.js `WebGLRenderer`, `Scene`, and `PerspectiveCamera`.
- **Lighting:** Basic `AmbientLight` and `DirectionalLight` to give depth to the 3D pipes.
- **Controls:** `OrbitControls` (imported via Three.js addons) to allow SketchUp-like panning, zooming, and orbiting with the mouse.
- **Context:** A simple `GridHelper` to act as the "floor" to give the user spatial orientation.

### 2. Raycasting & Interaction (The "Push-Pull" Core)
- **Mechanism:** Listens for mouse clicks on the canvas.
- **Raycaster:** Transforms 2D screen coordinates into a 3D ray to find where the user clicked on the grid plane.
- **State Machine:**
  - *Click 1:* Sets the starting `Vector3` point.
  - *Click 2:* Sets the ending `Vector3` point and triggers the pipe generation.

### 3. Pipe Generation (Smart Routing)
- **Mechanism:** Generates a 3D mesh connecting Point A and Point B.
- **Geometry:** Uses `THREE.TubeGeometry` mapped along a `THREE.LineCurve3` connecting the two points.
- **Material:** A simple grey/silver `MeshStandardMaterial` to resemble PVC or steel piping.
- **Constraint (MVP):** For the 30-minute timebox, routing strictly generates node-to-node curves snapped exactly to **0°, 45°, or 90° intervals** relative to the last drawn point, avoiding messy arbitrary lines.

### 4. Basic UI / Controls
- **Mechanism:** Absolute-positioned HTML overlay.
- **Features:**
  - "Clear Canvas" button.
  - Simple status text indicating current action (e.g., "Click start point", "Click end point").

## Deployment & Distribution
- **Distribution Model:** A single directory containing `index.html`, `app.js`, and `styles.css`.
- **Execution:** Can be run by simply opening `index.html` in a local browser or served via any basic static server (e.g., `python -m http.server`).
