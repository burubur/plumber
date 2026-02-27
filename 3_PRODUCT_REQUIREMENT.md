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

## 4. Anatomy of Plumbing Components
To ensure realistic representation of standard architectural plumbing systems, the following component geometries natively map to the structural nodes and segments:

- **Straight Pipes (Edges):** Perfect, un-curved cylindrical tubing representing mainline routing. 
  - **Sizing & Thickness Standards:** Real-world pipes are strictly defined by their **Nominal Pipe Size (NPS)**. In this application, generated pipes must visually and geometrically reflect standardized metrics:
    - **Outer Diameter (OD):** Fixed dimensional width determining the pipe's overall footprint (e.g. 2.375" for a 2" NPS pipe).
    - **Inner Diameter (ID) & Wall Thickness:** Pipes are explicitly hollow. Their internal radius is defined by subtracting the standardized wall thickness (e.g., Schedule 40, Schedule 80, or SDR 11) from the Outer Diameter. This ensures realistic fluid volume representation and accurate visual intersections when looking down open tube ends.
- **Couplings (Default Joints):** Flat, straight cylindrical sleeves/collars (slightly wider than the pipe) connecting two perfectly co-linear straight pipes, eliminating artificial "rounded" spherical intersections on straight lines.
- **Dynamic Elbows (Angled Joints):** Any joint deviating from a perfectly straight 180° line seamlessly generates an anatomically swept PVC-style elbow (using Bezier curves), featuring structural collars at both incident junction points. This natively handles 90°, 45°, and arbitrary routing angles.
- **Tees & Y-Ducts (Wyes):** Three-way structural intersections. T-ducts connect branching flows perpendicularly, while Y-ducts spread flows angularly. The application auto-detects the difference based on the angles of the connected arms.
- **Crosses:** Four-way structural intersections handling intersecting flows simultaneously.
- **Reducers:** Asymmetric conical transition joints connecting localized pipes of differing diametric widths cleanly.
- **Valves:** Operational inline control mechanisms represented visually with a main body and a perpendicularly mounted circular control wheel handle. 
- **End Caps (Covers):** ~~Removed~~ — open pipe ends are left as-is (plain joint) and terminated naturally by the network boundary.
- **Threaded Faucet Sockets:** End-point adapters transitioning a standard straight pipe segment into a threaded termination for faucet or fixture attachment.
- **Taps / Faucets:** Functional output fixtures attached to terminating sockets to dispense flow.

**Terminal Constraints:**
In realistic plumbing applications, terminal pipe ends may be left open for connection to fixtures or future extensions. Where required, users can assign a **Faucet Socket**, **Tap**, or **Reducer** to the terminal joint using the Fittings Catalog sidebar.

### Component Creation & Interaction Workflow
To effortlessly build structural plumbing networks, generating elements relies on two fundamental workflows (Implicit Drawing vs. Explicit Overrides):

1. **Straight Pipes (Edges)** 
   - **How to Create:** Click on the canvas to begin routing. Move the mouse to any 3D coordinate and click again. A straight cylindrical pipe is generated seamlessly connecting the two points implicitly.
   
2. **Couplings (Default Joints)** 
   - **How to Create:** Exists implicitly. When drawing a continuous line, stamping a point and continuing exactly perfectly straight forward automatically casts that midpoint node as a flat, straight coupling ring.
   
3. **Dynamic Elbows (Angled Joints)**
   - **How to Create:** Exists implicitly. While drawing a pipe network, turning the route off a perfect 180° straight line (e.g., turning left, right, up, or down by 90° or 45°) forces the intersection node to mathematically generate an anatomical swept elbow bend intuitively.

4. **Complex Fittings & Terminal Ends (Tees, Crosses, Valves, Reducers, Sockets, Taps)**
   - **How to Create:** These require *Explicit Geometry Overrides*.
   - **Step 1:** Single-click a pipe to select it (Object Mode — whole group highlighted).
   - **Step 2:** Double-click the **same pipe** to drill into **Edit Mode** — the specific joint or segment directly under the cursor is immediately selected for you.
   - **Step 3 (Optional):** In Edit Mode, single-click a different joint or segment within the same group to move focus without leaving Edit Mode. Double-click again to drill back out to Object Mode.
   - **Step 4:** Once a joint is selected in Edit Mode, click the desired catalog button on the left Fittings Catalog sidebar (e.g., "Tee", "Valve", "Reducer", "Faucet Socket") to instantly override the joint's geometry. Users should ensure every open end is manually assigned an appropriate terminal closure.

## 5. User Journeys & Feature Requirements

### Journey 1: Scene & Environment Navigation
**As a** user, **I want to** navigate the 3D space easily, **so that** I can view my design from any angle.
- **Grid Setup:** A highly visible contrasting 3D floor grid where **1 grid square = 1 Inch**. Subdivisions dynamically fade in as the absolute camera proximity increases. Background must be transparent.
- **Viewport Navigation:** Orbit (Middle-click), Pan (Right-click/Shift+Click), and Zoom (Scroll) controls.
- **Center View:** Pressing `C` frames the camera immediately around the existing pipeline geometries. Hovering on an object and mapping the Middle-Mouse scroll wheel physically pivots the camera identically upon the hovered mesh limit natively.
- **Ghost Wall Mode (X-Ray) [Roadmap]:** Future architectural geometry will support X-Ray states (`opacity: 0.3`, `depthWrite: false`) to ensure pipes remain visible beneath floors.
- **Isolation / Visibility Toggles:** Complex MEP networks require layer management. Users can toggle visibility by "System Type" (e.g., Hide all Sanitary Waste to focus exclusively on routing Cold Water).

### Journey 2: Drawing & Snapping a Pipe Segment
**As a** user, **I want to** click two points in space, **so that** a 3D pipe connects them.
- **Line vs. Pipe Mode:** The application delineates abstract pathing (Line Mode) from volumetric meshing (Pipe Mode). Drawing automatically routes thick, continuous 3D pipes dynamically upon clicking (`P` key).
- **Proximity Snapping (Intentional-Only):** Drawing near existing pipeline joints snaps the cursor to that joint's exact world position, guaranteeing a clean connection in `autoConnectPipes`. Snap behaviour is **intentional-only** — proximity never silently merges geometry:
  - **Snap radius:** 0.5 inch (`CONNECT_SNAP_DIST`). A click within 0.5" of an existing joint snaps to it and turns the endpoint exact. Two parallel pipes 0.6" apart are **not** merged.
  - **Snap target:** Only the **first click** (segment start) and **each subsequent click** (intermediate or final endpoint) snap to joints of *other* pipes. The currently-drawn pipe's own mesh is excluded to prevent self-snap mid-segment.
  - **Drift correction only:** After finalizing a pipe, `autoConnectPipes` runs a second pass with a tight 0.05" tolerance (`MERGE_DIST`) to collapse any floating-point drift between points that were already intentionally snapped. This pass never merges unrelated proximity.
- **Inferred Drawing Plane (SketchUp-style):** When starting a new pipe segment with no axis lock active, the application automatically selects the active 3D projection plane based on the current camera orientation. If the camera is looking mostly sideways (`|camDir.Z| < 0.3`), a **vertical plane** facing the camera is used so the cursor tracks elevation naturally — making it easy to continue routes at elevated positions. If the camera is tilted more top-down, the standard **horizontal ground plane (Z=0)** is used. Explicit axis locks (X, Y, Z, F) always override this auto-detection.
- **Axis Locking + Grid Colour Feedback:** Pressing **`X`**, **`Y`**, or **`Z`** globally restricts active movement and edge generation to that strict dimension. Pressing **`F`** restores diagonal Free routing. UI elements natively update with badge feedback `[X]`, `[Y]`, `[Z]`. **Additionally, the grid that corresponds to the active draw axis turns red** for the duration of the axis lock, giving instant visual confirmation of which reference plane is in use:
  - **X or Y locked** → the horizontal floor grid (XY) turns red.
  - **Z locked** → whichever vertical grid is currently visible (XZ or YZ) turns red.
  - **F (Free) pressed, or segment finalised** → all grids restore to their default blue-grey palette.
- **Manual Dimensioning:** While an axis is locked mid-draw, a user can type a numeric value (e.g., `-15`) and press `Enter` to forcibly draw a segment exactly 15 inches along that rigid dimension.
- **Seamless Continual Routing:** Confirming a segment via `Enter` immediately sets up the next coordinate, allowing the user to seamlessly chain numeric segments (e.g., hit `X`, type `5`, `Enter`, hit `Z`, type `10`, `Enter`) without utilizing the mouse.
- **Explicit Pipe Sizing & Nominal Diameters:** Users explicitly select a Nominal Pipe Size (NPS) (e.g., ½", ¾", 2") prior to drawing. Existing pipe sections can be selected in Edit Mode to instantly override or recalculate their physical geometric diameter.
- **Flow Direction Mechanics:** Volumetric pipes imply directionality (pressure moving from source to sink). Visual flow indicators (like faint moving arrows mapped onto the pipe material) show which way fluid travels. Mechanical components like Check Valves explicitly resolve orientation against this directional flow natively.

### Journey 3: Granular Editing & Dynamic View Modes
**As a** user, **I want to** precisely select pipeline nodes or segments, switch views to clearly see endpoints, and selectively delete them, **so that** I can correct routing mistakes logically.
- **Two Explicit, Persistent Interaction Modes (independent of render mode):**
  - **Object Mode** (default — toolbar icon: `Box`, key: `Tab` to switch): A single click on any part of a pipe selects the **entire pipe group** as one atomic unit. This mode never auto-switches based on click speed.
  - **Edit Mode** (active when orange pencil badge lit — key: `Tab` to switch): A single click selects **only the specific sub-element under the cursor** — the individual joint (`Joint #N`) or segment (`Segment N→N+1`). In Wireframe render mode, clicking a visible tube or joint dot resolves to the underlying real sub-element automatically. The status bar confirms: `Edit Mode — Joint #2 selected` or `Edit Mode — Segment 1→2 selected`. This element is the exclusive target for fitting overrides, granular deletion, or gizmo-driven dragging.
  - **Click-Count Selection Model (works in Solid and Wireframe modes):**
    - **Single-click:** Selects the **entire pipe group** (Object Mode). If already in Edit Mode, selects the specific sub-element under the cursor instead.
    - **Double-click:** Instantly enters **Edit Mode** and selects the **exact joint or segment directly under the cursor** — no pre-selection required, no need to press Tab first.
    - **Triple-click on a segment:** Enters Edit Mode and selects the **nearest joint (vertex)** to the ray-hit point on that segment — a fast shortcut to grab the endpoint of a segment without having to aim precisely at the small joint sphere.
    - **Double-click while in Edit Mode + single-click (no Shift):** Moves selection focus to the clicked sub-element.
  - **The two axes are fully independent:** Wireframe vs Solid render (`W` key) and Object Mode vs Edit Mode (`Tab` key) are separate toggles. A user can be in Wireframe + Edit Mode, Solid + Object Mode, or any other combination simultaneously.
- **Box Multiple Selection:** Users can click and drag over empty screen space locking a 2D bounding rectangle selecting active elements correctly dynamically.
- **Multi-Selection (Shift-Click):**
  - **Object Mode:** Hold `Shift` and click additional pipe groups to accumulate a multi-group selection.
  - **Edit Mode:** Hold `Shift` and double-click (or triple-click) additional joints or segments — each unique sub-element is added to the selection. Clicking the same element twice with Shift is a no-op (deduplication). All selected sub-elements blink simultaneously. The status bar shows `N element(s) selected`. The transform gizmo detaches when multiple sub-elements are selected (it cannot meaningfully point to two different positions at once).
- **Measurement Context / UI Tooltips:** Hovering over a segment actively displays a passive informational tooltip (e.g., `Length: 48" | Size: 2" | System: Cold Water`). Hovering over a vertex dynamically displays its `X, Y, Z` elevation coordinate.
- **Logical System Groupings (Fluid Types):** Rather than blindly painting unassociated colors, users assign a network exclusively to a specific "System Type" (e.g., Cold Water [Blue], Hot Water [Red], Sanitary Waste [Green]). This logically associates pipeline sections, enforcing system-wide colors and potentially preventing invalid cross-connections natively.
- **Network Cleaving:** Deleting a joint precisely severs a solid pipeline, logically splitting the network dropping into two independent, structurally resilient pipe groups out of the ashes of the original line.
- **Smart Conjunctions, Auto-connect, & Fittings Swap:** The routing engine passively analyzes interconnected pipe coordinates within the network natively. Straight paths utilize standard joints. Corner boundaries mathematically map to 90° or 45° `Elbows`. If 3 geometric segments physically intersect precisely at a singular coordinate, the joint dynamically morphs into a structurally valid `Tee` or `Y-duct (Wye)` fitting depending on the relative angles of the segments. If 4 or more segments converge, it natively constructs a `Cross`. Users can explicitly **override any auto-generated fitting** via the persistent **Fittings Catalog sidebar** on the left of the screen (see Section 6).
- **Granular Drawing Undo/Redo:** Pressing `Ctrl+Z` during active multi-point line plotting does not destroy the line. It smoothly pops exactly one drawn geometric segment coordinate backwards out of the active rendering array, preserving overall path plotting velocity natively. Redo reinstantiates them logically.

### Journey 4: Translating / Moving Components
**As a** user, **I want to** adjust the positions of my existing pipes or nodes, **so that** I don't have to delete and redraw them manually just to nudge them.
- **Move Mode:** Pressing `M` executes physical mapping translating selected networks, components, or vertices across view space natively tracking Mouse X/Y to spatial delta.
- **Axis constraints:** Lockingly pressing `X`, `Y`, `Z` forces manual sliding movements along an absolute specific direction exclusively. Releasing the mouse instantly regenerates connected edges resolving structurally tight geometric constraints.

### Journey 5: Architectural Context (Extrudable Base Primitives)
**As a** user, **I want to** generate abstract environmental shapes (boxes), **so that** I can route my plumbing safely around customized physical structural bounds (like tailored slabs, custom-angled joists, or complex drywall layouts).
- **Context Geometry Generation (The "Extrudable Box"):** Instead of rigid, predefined "Wall" or "Floor" tools, the UI provides a single generic, manipulable 3D primitive: the **Extrudable Box**. This single primitive acts as the foundation from which any localized structure (floor, wall, ceiling, pillar) is formed.
- **Hierarchical Geometry (Blender Philosophy):** Structural meshes are composed of native components—**Vertices, Edges, and Faces (Shapes)**. Building on the core interaction model, these structural elements can be granularly edited:
  - **Sub-Object Selection Modes (1, 2, 3):** To emulate Blender editing, structural topologies provide three distinct selection modes toggled by pressing `1` (Vertex), `2` (Edge), and `3` (Face) while in Edit Mode.
    - **Vertex Mode (1):** Displays discrete points at corners. Users can select and translate individual corner points to warp the structure.
    - **Edge Mode (2):** Highlights the boundary lines connecting vertices. Selecting and translating an edge skews the connected faces.
    - **Face Mode (3):** Highlights solid polygons. Selected faces can be translated or explicitly extruded (Push/Pull) along their normal to stretch the bounding volume seamlessly.
  - **Wireframe / Object Interaction Visuals:** While editing structures or when Wireframe render mode is active, the app clearly displays the box topology. Edges become visible outlines, and vertices materialize as clickable dots, allowing precise element targeting.
  - **Face Separation:** Users can separate specific 2D Faces of an extruded block to form independent thin 2D structural bounds.
- **Core Manipulability:** The standard transform tools apply to structures at both the Object level (the whole assembled mesh) and the Sub-object level (individual Vertices, Edges, Faces):
  - **Translate (Move):** Dragging the entire structural object or pinpointing specific sub-elements across spatial coordinates. For faces, this can trigger push/pull extrusions.
  - **Rotate / Scale:** Tweaking specific boundaries globally or introducing slopes to otherwise flat geometries.

### Journey 6: Persistence Across Sessions
**As a** user, **I want to** have my workspace automatically saved securely.
- **Local Storage Pipeline:** Pipeline configurations heavily serialize structurally native matrices (including precise localized colors mapped by explicitly painted individual sub-components) silently onto the browser's disk continuously.
- **Automatic Restoration:** Reloading immediately restores the full 3D pipeline network transparently retaining accurate layout architecture spanning offline usages securely without databases.

## 5. UI/UX Canvas Requirements
- **Canvas:** 100% viewport width and height (`100vw`, `100vh`). No scrolling bounds. Three reference grids exist as `THREE.GridHelper` objects using high-contrast colors for clear visibility against the pale background:
  - **Horizontal ground grid** (XY plane, Z = 0): Always visible on load — the primary spatial reference.
  - **Vertical XZ grid** (Y = 0, the "back wall" facing the Y axis): Hidden on load, revealed by pressing **Y**.
  - **Vertical YZ grid** (X = 0, the "side wall" facing the X axis): Hidden on load, revealed by pressing **X**.
  - Pressing the same key again hides the corresponding grid — all three act as independent toggles.
- **UI Overlay:** Excalidraw-like rounded corner styling dropping light shadows, grouping top tool actions compactly with SVG Lucide icon paths, scaling robust UI components responsive natively avoiding canvas interruptions.
- **Cursor Feedback:** The cursor feels responsive providing dynamic context cues representing active bounds (crosshairs, pointers) natively.
- **Selection State Feedback:** A selected object dynamically pulses its opacity to provide unambiguous visual distinction. The blink is active in **both Solid and Wireframe render modes** simultaneously — switching modes mid-selection does not reset the animation:
  - **Solid mode:** Selected meshes oscillate between **20% and 100%** opacity — a pronounced, deep pulse that makes the selection unmistakable.
  - **Wireframe mode:** The selected pipe's tube segment(s) and dot(s) pulse between **15% and 100%** opacity — a wide, high-contrast flash so the slender tubes and small dots are unmistakably identified even against a sparse scene.
  - **Edit Mode blink precision:** Only the **selected sub-element** (one joint or one segment) blinks — not the entire group. Both its solid mesh and wireframe sibling are enrolled in the blink loop so the animation survives render mode switches without re-clicking.

## 6. Anatomy of Editor

### Editing Tools
1. **Top Menu Bar**: Quick access for global tools, commands, and active modeling modes (Draw, Select, Add Structures). Includes a persistent **View Mode Badge** displaying the current render state (`Object Mode` — solid 3D render, or `Wireframe` — pipes as lines and joints as dots). Toggling the badge (or pressing `W`) switches modes instantly and the badge reflects the change with distinct visual styling (light for Object Mode, dark/purple for Wireframe).
2. **Left Sidebar — Fittings Catalog**: A persistent vertical panel on the left edge of the viewport listing all available fitting types as labelled icon cards (Auto, Elbow 90°, Elbow 45°, Tee, Cross, Reducer, Union, Ball Valve, Faucet Socket). Cards are greyed out when no joint is selected and become fully interactive when a vertex is selected — clicking a card dispatches the fitting override to the engine immediately.
3. **Bottom Menu Bar**: A persistent toolbar anchored to the bottom of the viewport. Contains **axis-lock badges** (X / Y / Z / Free) that highlight the active drawing axis, a **live length buffer** display when typing numeric dimensions, and a **Center View** button (`C`) that frames all scene geometry.
4. **Status Bar**: Live informational readout providing system feedback, tooltip coordinates, snap confirmation (e.g. `Snapped to joint (x, y, z)`), dimension inputs, and step-by-step guidance based on active states.

### Mouse & Trackpad Behavior
The application precisely mirrors Blender's trackpad and mouse navigation ergonomics on macOS:

- **Left Click**: Select an object (pipe, vertex, structure) or stamp a point in coordinate space while drawing.
- **Left Press & Hold & Move**: Drag to create a multi-element selection bounding box, or carefully translate/stretch a target object via gizmos. **Crucially, Left-Dragging explicitly does not trigger orbital camera movements** to prevent interrupting active object interactions or drawing flows natively.
- **Right Click**: Open contextual actions on selected elements, or forcefully cancel out of current drawing paths.
- **Right Press & Hold & Move**: Pan the camera across the active visual plane smoothly.
- **Middle Mouse Click**: Pivot the camera view or re-orient focus around a targeted specific node.
- **Middle Mouse Press & Hold & Move**: Orbit / Rotate the active 3D camera around the central target natively avoiding Left-Button collision.
- **Middle Mouse Scroll Up/Down**: Zoom the camera seamlessly in and out of the scene, using the **precise mouse cursor position as the zoom focal point** — the scene zooms toward or away from wherever the cursor is, not the screen centre. Physical scroll wheel events are detected by their `deltaMode` (LINE or PAGE units) or large per-frame delta (≥ 40 pixels), and routed to the cursor-pivot zoom function. Pinch-to-zoom uses the same cursor-pivot math.

**Trackpad Gestures (macOS — Blender-identical):**
- **Two-Finger Swipe** (no modifier): **Smart Nav Dispatch (Zoom vs Orbit)** — intelligently interprets the trackpad gesture direction seamlessly:
  - **Vertical Swipe / Scroll:** **Zooms** the camera in and out smoothly toward the exact mouse cursor position, scaling exponentially for precision (identical to physical mouse wheel zoom).
  - **Horizontal Swipe:** **Orbits** the camera left/right around the **active orbit pivot**.
  - **The orbit pivot is driven automatically by the current selection:**
  - **Object(s) selected:** The pivot glides smoothly to the **bounding-box centre** of all selected elements via exponential-decay animation. Subsequent two-finger orbit naturally circles the selected object(s).
  - **Selection cleared (Escape, click empty space, Tab switch):** The pivot smoothly returns to **world origin (0, 0, 0)** so empty-space orbit acts as a lazy-susan centered on the scene.
  - This behaviour is centralised in `updateSelectionState()` — every selection change (single click, Ctrl+A, delete, Tab) automatically updates the pivot with no additional code needed.
- **Pinch In / Out**: Zoom toward the mouse cursor position precisely (equivalent to scroll wheel zoom).
- **Shift + Two-Finger Swipe**: Pan the camera laterally across the horizontal and vertical canvas planes (equivalent to Blender's Shift + Middle Mouse drag).
- **Cmd + Two-Finger Swipe**: **Lookaround Mode** — the camera position stays completely frozen in space while only the view direction rotates in-place (FPS first-person look). Horizontal swipe sweeps the view left/right around the world Z-up axis; vertical swipe tilts the view up/down around the camera's own right axis. Useful for surveying the scene from a fixed vantage point without moving through space.
- **Three-Finger Swipe**: **Turntable Orbit** — orbits the camera around the pivot using cylindrical Z-up math (azimuth + elevation), while gently snapping `camera.up` back toward world Z with each frame. This acts as a self-correcting realignment tool: after getting disoriented from free trackball rotation, three-finger swiping naturally restores a readable "world looks up" orientation as you orbit.

### Space View
- **Unit System**: `1 world unit = 1 inch (in).` All distances typed, displayed, and computed are in inches. The default pipe radius of `0.25` = ¼ inch (½" diameter = standard ½" NPS pipe). Coordinates shown in tooltips and the status bar are in inches.
- **Canvas / Base Background**: The pure CSS web background provides a **dual-layer blueprint grid** (20px fine subdivisions + 100px major lines) at low opacity for infinite structural context extending to the edge of the browser tab.
- **Horizontal Ground Grid**: A `THREE.GridHelper` on the XY plane (Z-up, Z=0) rendered at **85% opacity**. **Each cell = 1 inch.** Coarse accent lines every 10 cells = **10 inches** apart. The total grid spans **100 × 100 inches** (8 ft 4 in). Fine subdivision lines are `#94afc7` and coarse accent lines are `#6b8fa8` — maintaining clear contrast against the CSS background. Carries colored axis indicators: **X = red**, **Y = green**. **Always visible on load; toggles with Z key.**
- **Vertical Reference Grids**: Two secondary `THREE.GridHelper` planes (XZ and YZ) at **45% opacity** using the same color palette and same 1-inch cell size. The XZ plane sits at Y=0 (back-wall reference, facing Y axis); the YZ plane sits at X=0 (side-wall reference, facing X axis). **Both start hidden on load** and are revealed on demand — Y key toggles XZ grid, X key toggles YZ grid.
- **Guidelines**: Temporary, conditionally visible infinity-lines extending from active nodes/axes indicating alignment projections while drawing or translating.

### Shortcuts
- **Cmd/Ctrl + A**: Select all non-hidden objects identically representing the current rendering view.
- **Space**: Instantly activate the global 'Select' mode and exit any active drawing states.
- **P, F**: Rapidly switch contextual placement or free-draw bindings natively.
- **X, Y, Z**: Dual-purpose keys — axis-locking AND grid plane visibility toggle:
  - **X**: Locks draw axis to X and **shows/hides the YZ plane** reference grid (the vertical wall perpendicular to the X axis, at X = 0).
  - **Y**: Locks draw axis to Y and **shows/hides the XZ plane** reference grid (the vertical wall perpendicular to the Y axis, at Y = 0).
  - **Z**: Locks draw axis to Z and **shows/hides the horizontal ground grid** (the XY plane at Z = 0).
  - The two vertical grids (X and Y) **start hidden** on load — first keypress reveals them; subsequent presses toggle. The horizontal ground grid starts visible as the primary spatial reference and toggles with Z.
  - If pressed while in 'Select' mode, instantly activates 'Draw' mode on that specific axis (unchanged behaviour).
- **M**: Trigger move/macro binding.
- **W**: Toggle **Render Mode** between Wireframe and Solid independently. Wireframe mode renders pipe segments as **slender tube meshes** (~12% of the pipe's radius — thin enough to look like a structural line but thick enough to be clearly visible in WebGL) and joints as individual points (dots, ~2.5× the pipe radius). Dots without assigned structural shapes (defaults/null) evaluate as red, otherwise they cleanly map to their assigned socket color. **In wireframe mode, selecting an object makes its tubes and dots blink visibly** (15%–100% opacity pulse), giving clear selection feedback even when no solid mesh is rendered. Render Mode is completely independent of selection depth (Object/Edit Mode).
- **Tab**: Toggle **Object Mode ↔ Edit Mode** (selection depth). Clears the current selection on switch so the new mode starts clean. The toolbar badge (pencil icon, orange when active) always reflects the current mode. This toggle is completely independent of the Wireframe/Solid render toggle.
- **H**: Toggle visibility of XYZ directional axes labels reference within the 3D space. The axes follow a strict SketchUp orientation natively: `Z` (Blue) points straight UP representing elevation, `X` (Red) spans Right, and `Y` (Green) spans Forward.
- **O**: **Smoothly reset the 3D camera to the isometric home view.** The camera glides to position `(10, 10, 10)` while the orbit pivot glides to world origin `(0, 0, 0)` via exponential-decay animation (~30 frames). `camera.up` is restored to `(0, 0, 1)` immediately so the X/Y/Z axes read correctly during and after the transition. The home position shows all three axes at equal proportion — no axis is foreshortened.

## 7. Competitor Landscape & Strategy
Analyzing tools exactly like **VBO Piping / VBO MEP Pro 3** within SketchUp natively presents demand spanning MEP plugin utilities generating pipes structurally. However, these explicitly enforce massive desktop prerequisites relying on strictly dual-stage "draw lines -> click convert to pipes" sequences dragging speed workflows drastically.

**Plumber's Strategy:** 
- Delivers rapid friction-free generation explicitly on open web tabs natively.
- Eliminates "Conversion steps" natively routing functional *WYSIWYG 3D Pipe Meshes instantly* trailing the cursor directly over grids mapping seamlessly while preserving the essential "Blender/Wireframe" architecture conceptually underneath enabling structural edit commands safely tracking tight logic flawlessly.
