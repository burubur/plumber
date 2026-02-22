# Product Requirements Document (PRD): Plumber (30-Minute Prototype)

## 1. Overview
This PRD outlines the requirements for the **30-Minute Prototype** of Plumber. The objective is to demonstrate the core value proposition: a dead-simple, browser-based 3D environment for routing MEP (specifically plumbing pipes) using a SketchUp-like push/pull interface.

## 2. Goals & Non-Goals
### Goals
- Prove that browser-based 3D geometry manipulation is viable for MEP routing.
- Deliver a working, clickable prototype within a 30-minute implementation timebox.
- Establish the baseline Three.js scene architecture (Camera, Lighting, Grid, Orbit Controls).
- Implement basic Raycasting to translate 2D mouse clicks into 3D coordinates.
- Implement Grid Snapping to ensure points align to regular intervals.
- **Implement Smart Conjunctions:** Pipes connect automatically if endpoints are in proximity, generating distinct spherical ball-joints to seamlessly traverse arbitrary angles instead of creating unnatural sharp breaks.

### Non-Goals (For this 30-min phase)
- Parametric catalogs (selecting specific PVC sizes or materials).
- Predefined fixtures (Toilets, Sinks).
- Saving, exporting, or Bill of Materials (BOM) generation.
- Clash detection.

## 3. Design Philosophy & Component Organization
If a user is trying to design a plumbing network directly using raw, thick 3D pipe shapes, it is inherently difficult to operate the editing efficiently; adding new segments or selecting a joint hidden inside complex, intersecting geometry is tricky to do. 

Therefore, the best approach is constructing and managing the network structurally by using **lines and dots** (segments and joints) as the foundation. To fully support granular editing and interaction natively within the 3D environment, the pipeline architecture relies on a hierarchy of **Components** rather than monolithic solid meshes.
- **Vertex (Joint - The Dot):** The most granular unit, representing an exact 3D coordinate where a system starts, ends, or bends. Visually represented as a Sphere. Moving a vertex dynamically recalculates any edges attached to it.
- **Edge (Segment):** The second tier in the hierarchy, representing the straight structural element connecting exactly two vertices. Visually represented as a Cylinder. Moving an edge dynamically translates both of its connected vertices simultaneously.
- **Component:** The third tier, which represents a complete, cohesive individual entity built from vertices and edges, such as a single contiguous pipeline or a dedicated electrical line run.
- **Component Group:** The fourth and highest level container, representing an arbitrarily grouped set. This can hold a mixture of components, a set of disparate edges, or a set of vertices.

By adopting this Component-based structural model, we allow users to precisely pick, box-select, translate, and modify specific bottlenecks within a complex pipe network without having to delete and redraw massive sections.

## 4. User Journeys & Acceptance Criteria

### Journey 1: Scene Navigation
**As a** user, **I want to** navigate the 3D space easily, **so that** I can view my design from any angle.
- **AC1:** **Dynamic Scale Grid:** The user is presented with a 3D canvas featuring a visual floor grid for orientation. The base fundamental scale is explicitly defined as **1 grid square = 1 Inch**. As the user zooms the camera closer to the grid plane, the UI logically adapts by natively revealing smaller, subdivided measurement fractions (e.g., 1/2 inch, 1/4 inch grids) dynamically, ensuring granular fidelity continuously scales with proximity. The background of the canvas MUST be transparent.
- **AC2:** The user can middle-click and drag the canvas to Orbit the camera around the center point, preventing interference with left-click drawing.
- **AC3:** The user can use the mouse wheel (or trackpad scroll) to zoom in and out.
- **AC4:** The user can right-click and drag (or shift+click) to pan the camera laterally.
- **AC5:** A floating toolbar with soft shadows and rounded borders (resembling Excalidraw) contains global operation buttons powered by minimalist Lucide icons. Notably, the Draw operations are distinctly split into two main tools toggles: **"Line Mode"**, which empowers users to explicitly draft abstract mathematical routing edges layout independently; and **"Pipe Mode"**, which intrinsically generates thick, tangible 3D volumetric plumbing meshes (with elbows) directly upon clicking.

### Journey 2: Drawing and Snapping a Pipe Segment
**As a** user, **I want to** click two points in space, **so that** a 3D pipe connects them.
- **AC1:** The user clicks near the grid plane. The system calculates the point and **snaps** it to the nearest whole grid coordinate to establish "Point A" (Start Node). By default, this point is on the ground plane (elevation 0). However, if the user explicitly switches the axis lock to `Z` or `Free` before establishing Point A, the system dynamically projects a mathematical interaction plane directly facing their camera, enabling users to seamlessly start rendering pipes floating natively in the air or deep underground.
- **AC2:** The system registers "Point A" and displays a visual indicator (red sphere).
- **AC3:** The user clicks a second time. The coordinate again snaps to the nearest grid point to establish "Point B" (End Node).
- **AC4:** **Axis Locking & Free Routing:** Routing defaults to strictly locking to one orthogonal axis (the **X-Axis**) when dragging the mouse, but can also be unlocked for free form / diagonal drawing.
- **AC5:** A visual interface panel specifically overlays on the screen showing `X`, `Y`, `Z`, and `Free` states, highlighting the active one. Additionally, the 3D grid physical origin displays dynamic directional Text Sprites (`+x`, `+y`, `+z`) so users immediately recognize map orientation and positive polarity.
- **AC6:** Drawing mode can be explicitly activated via the top toolbar or by pressing the **`P`** key (adopting the behavior of whichever "Line" or "Pipe" mode is currently active). If the user physically selects the "Line" button, plumbing creation enters pure Line Mode. If the user clicks the "Pipe" button, the engine automatically generates and routes the default pipe meshes concurrently across drawn paths. Furthermore, if the user presses the **`X`**, **`Y`**, **`Z`**, or **`F`** keys at any time without a mode natively open, the application defaults into drawing and dynamically locks the extension strictly to the pressed axis, or completely frees the bounds (`F`).
- **AC7:** A live visual preview (ghost pipe) follows the mouse cursor precisely respecting the active axis or spanning the diagonal vector if "Free" routing is selected.
- **AC8:** **Aborting & Finalizing:** The user can explicitly right-click their mouse to finalize the current pipeline and securely drop their active routing state without losing previous joints. Alternatively, the user can press the **`Escape`** key to forcibly clear the preview and abort drawing immediately, leaving intact any established structural pipes.
- **AC9:** If Point A or Point B is drawn sufficiently close to an existing pipe's endpoint, the endpoints "snap" together seamlessly.
- **AC10:** **Automatic Corner Generation (Elbows):** Drawing plumbing can be started by routing a line, and subsequently routing multiple lines in multiple directions continuously. At every corner where directions change, each edge will become an elbow duct type automatically. The system natively injects a distinctive universal spherical ball-joint mesh at these nodes to geometrically serve as a 90° Elbow, a 45° Elbow, or any arbitrary angle required to safely resolve the turn.
- **AC11:** **Segment Division & Intersections:** A single solid pipe line can be dynamically divided into multiple smaller interconnected segments. This is required specifically to support creating new openings, or to physically join a new intersecting pipe line approaching from a different direction. If a user draws a router line that snaps directly into the middle of an existing pipe, the system instantly splits the original pipeline and generates a branching **Tee fitting (T-junction)**.
- **AC12:** If the user clicks a point that is NOT in direct proximity to an existing pipe, it will NOT connect to it, resulting in a strictly separated pipe line.
- **AC13:** **Manual Dimensional Routing:** After plotting a starting coordinate, instead of merely tracking the cursor via mouse, the user can explicitly press the **`X`**, **`Y`**, or **`Z`** key to lock the drawing axis, and then immediately type a numeric value (e.g., `5`) using the keyboard. The user must then explicitly press `Enter` to confirm, otherwise the pipe will not be created, and the status bar displays "Hit enter to confirm" while typing. This forcibly draws a pipeline segment extending exactly that specified distance along the locked axis. Reflecting the visual grid, the default absolute measurement unit is definitively set to **inches (in)**. A responsive UI length badge reflects the typed numerals mid-routing.
- **AC14:** **Seamless Continual Routing:** Immediately after pressing `Enter` to finalize a dimensional segment, the newly created endpoint automatically becomes the active starting coordinate for the next segment, retaining the last edge. For example: the user clicks a start point -> hits `X` or `Y` or `Z` -> inputs `10` -> hits `Enter` (a line is seamlessly created) -> then immediately hits `Y` -> inputs `5` -> hits `Enter` (a new connecting line is created). This enables a seamless continual piping creation flow without ever needing to touch or move the mouse again.

### Journey 3: Undo and Redo Actions
**As a** user, **I want to** undo my most recent actions, **so that** I can correct mistakes without clearing the entire canvas.
- **AC1:** The user can click an "Undo" button or press `Ctrl+Z` (or `Cmd+Z` on Mac) to remove the most recently finished pipe segment.
- **AC2:** The user can click a "Redo" button or press `Ctrl+Y` (or `Cmd+Shift+Z` on Mac) to restore an undone pipe segment.
- **AC3:** If the user draws a new pipe while in an "undone" state, the redo history is cleared.

### Journey 4: Selecting and Deleting Components
**As a** user, **I want to** precisely select pipeline nodes or segments and delete them, **so that** I can remove specific structural bottlenecks.
- **AC1:** The user can explicitly activate selection mode by clicking the "Select Mode" button on the toolbar or by pressing the **`Spacebar`** key, suspending drawing operations.
- **AC2:** **Network Selection (Single Click):** By default, when a user clicks any vertex or edge on the grid, it auto-selects the entire physically connected pipeline network (all joined components and groups) instantly for broad manipulation.
- **AC3:** **Multi-Selection (Shift-Click):** The user can hold the `Shift` key while clicking to accumulate new networks into the selection.
- **AC4:** **Isolate Selection (Double-Click):** If the user double-clicks on any single vertex or edge, the selection immediately narrows from the full network down to *only* that specific intersected child component.
- **AC5:** **Re-Network Selection (Triple-Click):** If the user rapidly triple-clicks the isolated component, it will expand the selection back out to grab the entire physically connected pipeline network once again.
- **AC6:** **Box Multiple Selection:** Users can click and drag over empty space to draw a dashed rectangle selection box. Upon releasing, any vertex or edge components that physically fall within that 2D screen region are aggregated into a multi-selection state.
- **AC7:** When a structural component is selected, it becomes visually highlighted by applying a blinking animation (oscillating opacity between 50% and 100%) directly to that specific sphere or cylinder, keeping the rest of the unselected pipe structure solid.
- **AC8:** Individual segments or vertices can be painted uniquely. Selecting an object and clicking a color palette swatch instantly recolors ONLY that sub-component section. This is persistently saved across moves and reloads.
- **AC9:** The status text natively tracks how many items are currently selected.
- **AC10:** Pressing the `Backspace` or `Delete` key instantly removes ONLY the currently selected vertexes or edges. If an edge or inner vertex is removed from the middle of a continuous pipe, the system cleanly cleaves the network, breaking the pipe into multiple independent, structurally sound groups without destroying unaffected segments. Clicking an empty space deselects everything.
- **AC11:** **Draw from Selection:** If the user has a vertex or edge selected and transitions into Draw Mode (e.g., by pressing **`P`**), the system automatically acquires the exact coordinate that was clicked and instantly begins a new pipeline routing directly from that node, allowing seamless drawing continuations without needing to manually realign the cursor.

### Journey 5: Translating / Moving Components
**As a** user, **I want to** adjust the positions of my existing pipes or nodes, **so that** I don't have to delete and redraw them manually just to nudge them.
- **AC1:** The user can press the **`M`** key at any point to transition into **Move Mode**. If they click and drag the canvas without having selected anything yet, the system intelligently drops them gracefully back into standard selection state to prevent interaction lockouts.
- **AC2:** Once in Move Mode, the user can manually drag the pointer to intuitively shift the coordinates of the selected components parallel to the camera's view intuitively (Up, Down, Left, Right across the screen), eliminating the restriction of previous ground-plane sliding.
- **AC3:** **Axis-Locked Move:** After pressing `M`, if the user presses `X`, `Y`, or `Z` individually, it will explicitly lock the movement delta specifically to that axis regardless of mouse drift.
- **AC4:** Because the selected components are dynamically moved, the pipeline framework intrinsically regenerates connected edges resolving to the repositioned vertex nodes mathematically, updating immediately upon drag.

### Journey 6: Persistence Across Sessions
**As a** user, **I want to** have my workspace automatically saved, **so that** if I refresh the page or return later, my progress is not lost.
- **AC1:** Every time a pipe is finalized, undone, or redone, the application silently saves the current workspace state to the browser's local storage.
- **AC2:** When the user reloads or reopens the browser tab, the application automatically reads the local storage and restores the 3D pipe network exactly as it was.
- **AC3:** The Undo/Redo history stack resets on a fresh page load; the application restores the visual pipes but establishes the recovered layout as the base "Action 0".

### Journey 7: Viewport Controls & Resets
**As a** user, **I want to** easily reset the camera view to the center of my work, **so that** I don't get lost in the infinite 3D space after panning or zooming too far away.
- **AC1:** A persistent "Center View" button (Target/Focus icon) is available in the bottom UI panel.
- **AC2:** Clicking the button or pressing the **`C`** hotkey instantly transports the camera and target focus to frame the currently built pipeline structures.
- **AC3:** If the workspace is empty, it elegantly resets the camera precisely to the default origin starting angle.
- **AC4:** Pressing and holding the middle mouse scroller wheel securely pivots the camera directly upon the hovered object, making it the "Stationary Object" of rotation while preserving the camera's angle flawlessly.

### Journey 8: Injecting Advanced Plumbing Fittings
**As a** user, **I want to** insert specialized plumbing components like valves and reducers into my network, **so that** my model represents a functionally accurate mechanical system rather than just abstract lines.
- **AC1:** The user can select an existing vertex/joint in Select Mode and explicitly trigger a "Fitting Menu" (via UI button or hotkey) to swap the generic spherical joint into a specialized mechanical fitting.
- **AC2:** **Supported Fitting Types:** The system specifically supports injecting distinctive meshes for: **90° Elbow**, **Reducer**, **Valve**, **Tee Junction**, and **Cross (4-way)**.
- **AC3:** **Intelligent Alignment:** Replaced fittings automatically rotate and orient their 3D geometry to seamlessly align with the ingress and egress vectors of the connected pipes (e.g., a valve wheel facing outward/upward relative to the pipe run).
- **AC4:** **Reducers:** If a **Reducer** fitting is inserted, it inherently alters the dimensional state; any subsequent pipes drawn extending out from the narrow end of the reducer will automatically inherit the new scaled-down pipe radius.
- **AC5:** Fitting components like **Valves** feature uniquely identifiable geometry (e.g., incorporating a distinctly colored handwheel/handle) to instantly visually differentiate them from standard structural joints.
- **AC6:** **Mathematical Anti-Clipping:** The internal geometry engine will explicitly calculate the adjoining pipe radii and routing angles to ensure that wide, pronounced fitting geometry (like valve wheels, large flanges, or tee ridges) mathematically rotate cleanly into open space and never clip perpendicularly into the structural body of the connected pipes themselves.
## 5. UI/UX Requirements
- **Canvas:** 100% viewport width and height (`100vw`, `100vh`). No scrolling. Built utilizing an "Infinite" 3D ground grid. Rather than forcing memory-heavy gigantic bounds, the infinite grid efficiently locks to the camera's coordinates mathematically utilizing a custom fading GLSL shader (making edges dissolve seamlessly into the background to simulate absolute infinity).
- **Overlay UI:** A minimalistic HTML `div` overlay containing:
  - App Title ("Plumber Prototype").
  - Status text indicating state (e.g., "Ready: Click to start pipe").
- **Cursor Feedback:** The cursor must feel responsive over the 3D canvas (e.g., `crosshair` when drawing).

## 6. Deployment Architecture
- **Single-File Integrity:** The entire application (Three.js 3D logic, user interaction state, CSS styling, and component markup) natively compiles down strictly into a single standalone `index.html` file.
- **Serverless GitHub Pages Ready:** Because it safely relies entirely on client-side ES modules via unpkg without dense framework bundling or trailing backend prerequisites, this single document can be immediately dropped into any static host (like GitHub Pages, Vercel, or Netlify) for instantaneous global deployment and frictionless peer access.

## 7. Competitor Analysis & Market Landscape
To ensure Plumber's core value proposition addresses real workflow gaps, we've reviewed existing MEP plugins for SketchUp, with a specific focus on **VBO MEP**.

### VBO MEP (Primary Competitor Profile)
**Free Plugins:**
- **VBO Piping:** A functional script allowing users to convert 2D grouped edges into 3D pipes, injecting basic fittings at vertices.
- **VBO Ducting (Basic):** Similar utility focused on simple rectangular and round duct branches.

**Paid Plugins:**
- **VBO MEP Piping Pro 3:** An advanced, premium suite supporting comprehensive workflow systems (pipes, conduits, cable ladders, drainage). It features dynamic fitting replacements, detailed Bill of Material (BOM) generation, and multi-system integration.

#### VBO Piping Pro 3 Premium Features (For Future Roadmap Reference)
*Note: The following features are identified from VBO Piping Pro but are explicitly **Excluded (Non-Goals)** for the current 30-Minute Prototype. They are documented here to guide long-term product vision.*

- **Multi-System Support:** Designing not just pipes, but rectanglar ducts, cable trays, cable ladders, and electrical trunking natively.
- **Dynamic Fitting Substitution:** The ability to manually click an auto-generated fitting (like an elbow) and swap it out for a different specific fitting (e.g., swapping a 90-degree elbow for a Tee, or adding a Reducer Bushing).
- **Component Catalogs:** Pre-loaded, dimensionally accurate collections of specific real-world materials (e.g., PVC, HDPE, PPR, welded metal, electrical conduit).
- **2D / 3D Display Toggling:** The ability to instantly strip complex 3D pipe meshes down to simple 2D structural lines (edges) to dramatically improve viewport performance and reduce lag in massive architectural models.
- **Branch Naming & Color Coding:** Applying custom tags, names, and visual hex colors to specific pipe runs (e.g., coloring all hot water lines red, and cold water lines blue).
- **Bill of Materials (BOM) Excel Export:** Quantifying every single foot of pipe length and tallying up the exact count of specific fittings, exporting directly to a spreadsheet for contractor purchasing.
- **Source-Edge Editing:** Going back into an already finalized 3D pipe, extracting its source underlying mathematical line (edge), dragging a vertex, and having the entire 3D pipe mesh re-flow and wrap around the newly modified path. (Note: Plumber is inherently attempting this natively via its Component hierarchy).

### Other Notable SketchUp MEP Plugins
**Premium / Paid:**
- **Trimble MEPdesigner:** The official SketchUp Pro extension tailored for contractors with vast electrical/mechanical catalogs.
- **Medeek Electrical & HVAC:** Niche, highly accurate plugins explicitly built for standard residential and commercial geometry generation.
- **Stabicad / Revizto:** Enterprise BIM coordination platforms that handle clash detection and issue tracking.

**Free Utility Extensions (Often MacGyvered for MEP):**
- **Curviloft / Joint Push/Pull:** Extensively used by free-tier users to sweep organic surfaces to fake custom pipes or flexible ducts.
- **CLF Shape Bender:** Allows bending complex shapes along a path (useful for flexible conduit).

### Strategic Takeaway for Plumber MVP
VBO MEP demonstrates significant demand for simple, edge-to-pipe generation. However, it requires a heavy desktop host (SketchUp) and paid licensing for advanced features, and relies heavily on a 2-step process (drawing lines, *then* converting to pipes). 

**Plumber's core differentiators:**
1. **Instant Web Access:** Delivering friction-free routing natively in the browser—accessible anywhere, requiring zero installation.
2. **Line and Dot Foundation powering WYSIWYG Output:** While Plumber skips the manual 2-step process of other tools, it deliberately structures the internal network using mathematical segments and joints (lines and dots). Relying purely on raw pipe shapes makes selecting joints or adding new segments too tricky to operate. Instead, Plumber actively routes a standard plumbing pipe instantly on top of this line-and-dot structure, allowing for immediate visual feedback and WYSIWYG plumbing design while maintaining precise, effortless editing.
