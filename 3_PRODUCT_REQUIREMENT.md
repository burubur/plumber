# Product Requirements Document (PRD): Plumber MEP

## 1. Overview
**Plumber** is a browser-based 3D design tool focused on Mechanical, Electrical, and Plumbing (MEP) routing. It combines a **Blender-style data architecture** (high-performance instancing, data-blocks, and dependency graphs) with a **SketchUp-style User Experience** (direct modeling, snapping, and "push/pull" simplicity).

## 2. Strategic Objectives & Goals
### Goals
- **Blender Performance Strategy:** Utilize Scene Graph logic and hierarchical component updates to render complex MEP networks efficiently.
- **SketchUp UX:** Implement "dead-simple" interaction where users draw segments that snap to grids, axes, and existing nodes natively within the browser.
- **MEP Focus:** Prioritize plumbing and wiring connectivity over general 3D surface modeling.
- Deliver a working, clickable core prototype establishing baseline environmental controls and pipeline generation.

### Non-Goals (For prototype phase)
- Parametric catalogs (selecting extremely specific PVC sizes by brand name).
- Predefined architectural fixtures (e.g., highly detailed Toilets, Sinks).
- Save-To-Disk Exporting or Bill of Materials (BOM) CSV generation.
- Automated Clash detection against external CAD models.

## 3. Core Architecture (The "Blender" Approach) & Design Philosophy
If a user is trying to design a plumbing network directly using raw, thick 3D pipe volumetric shapes, operating the editing becomes inherently difficult (extracting a joint hidden inside complex, intersecting geometry is frustrating).  
Therefore, Plumber constructs and manages networks structurally by using **lines and dots (segments and joints)** as the baseline foundation.

The pipeline architecture relies on a hierarchy of **Components** rather than monolithic solid meshes:
- **Vertex (Joint):** The most granular unit; an exact 3D coordinate where a system starts, ends, or bends. Moving a vertex dynamically recalculates any edges attached to it.
- **Edge (Segment):** The straight structural element connecting exactly two vertices. Moving an edge dynamically translates both connected vertices simultaneously.
- **Component / Component Group:** The container representing an entire cohesive pipeline entity built from vertices and edges.
- **Dependency Graph:** Changing a vertex updates the transformation mappings of all neighboring segments automatically.

## 4. Feature Requirements & User Journeys

### 4.1. Scene & Environment
- **Dynamic Scale Grid:** A 3D floor grid where **1 grid square = 1 Inch**. Subdivisions dynamically fade in as the absolute camera proximity increases.
- **Viewport Navigation:** Orbit (Middle-click), Pan (Right-click/Shift+Click), and Zoom (Scroll) controls.
- **Center View:** Pressing `C` frames the camera immediately around the existing pipeline geometries.
- **Ghost Wall Mode (X-Ray) [Roadmap]:** Future architectural geometry will support X-Ray states (`opacity: 0.3`, `depthWrite: false`) to ensure pipes remain visible beneath floors.

### 4.2. Drawing & Snapping
- **Line vs. Pipe Mode:** The application delineates abstract pathing (Line Mode) from volumetric meshing (Pipe Mode). Drawing automatically routes thick, continuous 3D pipes dynamically upon clicking (`P` key).
- **Proximity Snapping:** Drawing near existing pipeline nodes automatically snaps the cursor to merge connections securely.
- **Axis Locking:** Pressing **`X`**, **`Y`**, or **`Z`** globally restricts active movement and edge generation to that strict dimension. Pressing **`F`** restores diagonal Free routing.
- **Manual Dimensioning:** While an axis is locked mid-draw, a user can type a numeric value (e.g., `-15`) and press `Enter` to forcibly draw a segment exactly 15 inches along that rigid dimension.
- **Seamless Continual Routing:** Confirming a segment via `Enter` immediately sets up the next coordinate, allowing the user to seamlessly chain numeric segments (e.g., hit `X`, type `5`, `Enter`, hit `Z`, type `10`, `Enter`) without utilizing the mouse.

### 4.3. MEP Logic & Granular Editing
- **Dynamic View/Edit Modes:** 
  - **View Mode (Single Click):** Clicking a pipe selects the *entire* network group and renders it as thick, physical plumbing elements gently pulsing.
  - **Edit Mode (Double Click):** Double-clicking an exact vertex or individual edge focuses selectively on that element. The parent pipe instantly transforms into a thin line-and-dot structural wireframe, ensuring the user can manipulate deep junctions without mesh obstruction.
- **Moving Components:** Pressing `M` transitions into movement, physically shifting selected networks, components, or vertices across the screen space, actively regenerating connected edges along the way.
- **Granular Drawing Undo:** Pressing `Ctrl+Z` during active multi-point line plotting does not destroy the line, but rather gracefully pops only the last drawn geometric segment off the stack, maintaining plotting fluidity.
- **Network Cleaving:** Deleting a joint precisely severs a solid pipeline, spawning two independent, structurally resilient pipe groups out of the ashes of the original line.
- **Smart Conjunctions & Fittings Swap:** Spherical ball-joints visually populate all corners automatically. Within Edit Mode, selecting a vertex reveals a Fittings catalog panel, allowing users to override the sphere with mechanical components (Valves, 90° Elbows, Tees, Crosses, Reducers).

### 4.4. Persistence
- **Local Storage Pipeline:** Pipeline configurations are deeply serialized (including precise localized colors of explicitly painted fittings) and saved automatically to the browser. Reloading instantly restores the 3D pipeline network transparently without a database.

## 5. Deployment Architecture & Technology Stack
The prototype compiles into a **single standalone `index.html`** file utilizing CDN imports for zero-installation deployment (usable natively on GitHub Pages).

| Layer | Technology |
| :--- | :--- |
| **3D Rendering & Scene Graph** | **Three.js** |
| **Interaction / UI** | **Vanilla JS (ES6) / HTML5 CSS overlays** |
| **Icons** | **Lucide Icons (SVG generation)** |
| **Persistence** | **Browser LocalStorage JSON Serialization** |

## 6. Strategic Differentiators
- **Instant Web Access:** Delivering friction-free MEP routing natively in the browser without installing dense CAD applications.
- **Line and Dot Foundation powering WYSIWYG Output:** Rather than requiring a 2-step process (drawing abstract lines, hitting 'convert', and hoping the solid works), Plumber generates accurate thick MEP solids *instantly* upon clicking, while preserving the lightweight, simple line-and-dot framework underneath to allow for frictionless structural editing later.
