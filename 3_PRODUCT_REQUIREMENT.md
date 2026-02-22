# Product Requirements Document (PRD): Plumber MEP (Prototyping Phase)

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
- **Vertex (Joint - The Dot):** The most granular unit; an exact 3D coordinate where a system starts, ends, or bends. Visually represented as a Sphere. Moving a vertex dynamically recalculates any edges attached to it.
- **Edge (Segment):** The straight structural element connecting exactly two vertices. Visually represented as a Cylinder. Moving an edge dynamically translates both connected vertices simultaneously.
- **Component / Component Group:** The container representing an entire cohesive pipeline entity built from vertices and edges.
- **Dependency Graph:** Changing a vertex updates the transformation mappings of all neighboring segments automatically.

By adopting this Component-based structural model, we allow users to precisely pick, box-select, translate, and modify specific bottlenecks within a complex pipe network without having to delete and redraw massive sections.

## 4. User Journeys & Feature Requirements

### Journey 1: Scene & Environment Navigation
**As a** user, **I want to** navigate the 3D space easily, **so that** I can view my design from any angle.
- **Grid Setup:** A 3D floor grid where **1 grid square = 1 Inch**. Subdivisions dynamically fade in as the absolute camera proximity increases. Background must be transparent.
- **Viewport Navigation:** Orbit (Middle-click), Pan (Right-click/Shift+Click), and Zoom (Scroll) controls.
- **Center View:** Pressing `C` frames the camera immediately around the existing pipeline geometries. Hovering on an object and mapping the Middle-Mouse scroll wheel physically pivots the camera identically upon the hovered mesh limit natively.
- **Ghost Wall Mode (X-Ray) [Roadmap]:** Future architectural geometry will support X-Ray states (`opacity: 0.3`, `depthWrite: false`) to ensure pipes remain visible beneath floors.

### Journey 2: Drawing & Snapping a Pipe Segment
**As a** user, **I want to** click two points in space, **so that** a 3D pipe connects them.
- **Line vs. Pipe Mode:** The application delineates abstract pathing (Line Mode) from volumetric meshing (Pipe Mode). Drawing automatically routes thick, continuous 3D pipes dynamically upon clicking (`P` key).
- **Proximity Snapping:** Drawing near existing pipeline nodes automatically snaps the cursor to merge connections securely.
- **Axis Locking:** Pressing **`X`**, **`Y`**, or **`Z`** globally restricts active movement and edge generation to that strict dimension. Pressing **`F`** restores diagonal Free routing. UI elements natively update with badge feedback `[X]`, `[Y]`, `[Z]`.
- **Manual Dimensioning:** While an axis is locked mid-draw, a user can type a numeric value (e.g., `-15`) and press `Enter` to forcibly draw a segment exactly 15 inches along that rigid dimension.
- **Seamless Continual Routing:** Confirming a segment via `Enter` immediately sets up the next coordinate, allowing the user to seamlessly chain numeric segments (e.g., hit `X`, type `5`, `Enter`, hit `Z`, type `10`, `Enter`) without utilizing the mouse.

### Journey 3: Granular Editing & Dynamic View Modes
**As a** user, **I want to** precisely select pipeline nodes or segments, switch views to clearly see endpoints, and selectively delete them, **so that** I can correct routing mistakes logically.
- **Dynamic View/Edit Modes:** 
  - **View Mode (Single Click):** Clicking a pipe explicitly auto-selects the *entire* network group and renders it as thick, physical plumbing elements gently pulsing logic.
  - **Edit Mode (Double Click):** Double-clicking an exact vertex or individual edge focuses selectively on that single element. The parent pipe instantly transforms into a thin line-and-dot structural wireframe, ensuring the user can manipulate deep junctions without mesh obstruction. Triple-clicking restores the massive select scale logically.
- **Box Multiple Selection:** Users can click and drag over empty screen space locking a 2D bounding rectangle selecting active elements correctly dynamically.
- **Multi-Selection (Shift-Click):** The user can specifically hold the `Shift` key while clicking to accumulate and build multiple distinct networks, lines, or granular segments into a combined selection array seamlessly.
- **Color Modification:** Individual segments or vertices can be painted uniquely. Selecting an exact structural element while in Edit Mode and clicking a color palette swatch instantly recolors ONLY that sub-component section permanently.- **Network Cleaving:** Deleting a joint precisely severs a solid pipeline, logically splitting the network dropping into two independent, structurally resilient pipe groups out of the ashes of the original line.
- **Smart Conjunctions & Fittings Swap:** Spherical ball-joints intuitively visually populate all standard structural corner points automatically. Within Edit Mode, selecting a singular vertex natively generates a floating "Fittings Catalog panel", allowing users to override the sphere geometrically embedding true mechanical components (Valves, 90° Elbows, Tees, Crosses, Reducers).
- **Granular Drawing Undo/Redo:** Pressing `Ctrl+Z` during active multi-point line plotting does not destroy the line. It smoothly pops exactly one drawn geometric segment coordinate backwards out of the active rendering array, preserving overall path plotting velocity natively. Redo reinstantiates them logically.

### Journey 4: Translating / Moving Components
**As a** user, **I want to** adjust the positions of my existing pipes or nodes, **so that** I don't have to delete and redraw them manually just to nudge them.
- **Move Mode:** Pressing `M` executes physical mapping translating selected networks, components, or vertices across view space natively tracking Mouse X/Y to spatial delta.
- **Axis constraints:** Lockingly pressing `X`, `Y`, `Z` forces manual sliding movements along an absolute specific direction exclusively. Releasing the mouse instantly regenerates connected edges resolving structurally tight geometric constraints.

### Journey 5: Persistence Across Sessions
**As a** user, **I want to** have my workspace automatically saved securely.
- **Local Storage Pipeline:** Pipeline configurations heavily serialize structurally native matrices (including precise localized colors mapped by explicitly painted individual sub-components) silently onto the browser's disk continuously.
- **Automatic Restoration:** Reloading immediately restores the full 3D pipeline network transparently retaining accurate layout architecture spanning offline usages securely without databases.

## 5. UI/UX Canvas Requirements
- **Canvas:** 100% viewport width and height (`100vw`, `100vh`). No scrolling bounds. Utilizes specifically bound `THREE.GridHelper()` math preserving native infinite looping horizons safely.
- **UI Overlay:** Excalidraw-like rounded corner styling dropping light shadows, grouping top tool actions compactly with SVG Lucide icon paths, scaling robust UI components responsive natively avoiding canvas interruptions.
- **Cursor Feedback:** The cursor feels responsive providing dynamic context cues representing active bounds (crosshairs, pointers) natively.

## 6. Competitor Landscape & Strategy
Analyzing tools exactly like **VBO Piping / VBO MEP Pro 3** within SketchUp natively presents demand spanning MEP plugin utilities generating pipes structurally. However, these explicitly enforce massive desktop prerequisites relying on strictly dual-stage "draw lines -> click convert to pipes" sequences dragging speed workflows drastically.

**Plumber's Strategy:** 
- Delivers rapid friction-free generation explicitly on open web tabs natively.
- Eliminates "Conversion steps" natively routing functional *WYSIWYG 3D Pipe Meshes instantly* trailing the cursor directly over grids mapping seamlessly while preserving the essential "Blender/Wireframe" architecture conceptually underneath enabling structural edit commands safely tracking tight logic flawlessly.
