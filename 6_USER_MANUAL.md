# Plumber MEP — User Manual

> **Version:** Prototype Phase  
> **Unit system:** 1 world unit = 1 inch (in)  
> **Platform:** Browser (desktop, macOS trackpad supported)

---

## Table of Contents

1. [Interface Overview](#1-interface-overview)
2. [Navigation — Camera Controls](#2-navigation--camera-controls)
3. [Drawing Pipes](#3-drawing-pipes)
4. [Selection — Object Mode vs Edit Mode](#4-selection--object-mode-vs-edit-mode)
5. [Changing Color, Size & Fittings](#5-changing-color-size--fittings)
6. [Moving Objects](#6-moving-objects)
7. [Render Modes — Solid vs Wireframe](#7-render-modes--solid-vs-wireframe)
8. [Reference Grids & Visual Aids](#8-reference-grids--visual-aids)
9. [Architectural Structures (Floors & Walls)](#9-architectural-structures-floors--walls)
10. [Undo, Redo & Auto-Save](#10-undo-redo--auto-save)
11. [Keyboard Shortcut Reference](#11-keyboard-shortcut-reference)

---

## 1. Interface Overview

```
┌─────────────────────────────────────────────────────────┐
│                      Top Toolbar                        │  ← Mode badges, tools
├──────────┬──────────────────────────────────────────────┤
│ Fittings │                                              │
│ Catalog  │              3D Viewport                     │
│ (left)   │                                              │
│          │                                              │
│  Auto    │                                              │
│  Elbow   │                                              │
│  Tee     │                                              │
│  Cross   │                                              │
│  Valve   │                                              │
│  …       │                                              │
├──────────┴──────────────────────────────────────────────┤
│          Bottom Bar — Axis Badges | Length | Center     │
└─────────────────────────────────────────────────────────┘
```

| Zone | Purpose |
|---|---|
| **Top Toolbar** | Switch between Draw / Select / Add Structure modes; toggle View Mode (Solid ↔ Wireframe) |
| **Left Sidebar — Fittings Catalog** | Override a selected joint's geometry (Tee, Valve, Reducer, etc.) |
| **Bottom Bar** | Active axis lock badge, live length display when typing, Center View button |
| **Status Bar** | Live feedback: current mode, what is selected, snap confirmations, coordinate readout |
| **3D Viewport** | The entire browser window — draws, navigates, and renders in real time |

---

## 2. Navigation — Camera Controls

### Mouse

| Action | Result |
|---|---|
| **Middle-click** | Re-pivot orbit around clicked point |
| **Middle-hold + drag** | Orbit / tumble camera |
| **Right-hold + drag** | Pan camera laterally |
| **Scroll wheel** | Zoom toward cursor |

### Trackpad (macOS)

| Gesture | Result |
|---|---|
| **Two-finger swipe** | **Trackball Orbit** — free 360° rotation around the active pivot |
| **Pinch in / out** | Zoom in / out |
| **Shift + two-finger swipe** | Pan camera (like Shift + Middle Mouse in Blender) |
| **Cmd + two-finger swipe** | **Lookaround** — camera stays fixed, only the view direction rotates (FPS look) |
| **Three-finger swipe** | **Turntable Orbit** — Z-up self-correcting orbit; use this to straighten the horizon after free-rotating |

### Helpful Keys

| Key | Action |
|---|---|
| `O` | **Reset to home view** — smooth animated glide to isometric position `(10, 10, 10)`, pivot at origin |
| `C` | **Center View** — frame all existing pipe geometry; or, clicking any object automatically pivots orbit to it |

> **Tip:** After free-tumbling with two-finger swipe, use **three-finger swipe** to gently realign the world so "up" looks up again.

---

## 3. Drawing Pipes

### Starting a pipe

1. Press **`P`** (or click the Draw tool in the toolbar) to enter Draw mode.
2. **Click anywhere on the grid** to stamp the start point. A red marker dot appears.
3. **Move your mouse** — a ghost pipe preview trails the cursor.
4. **Click again** to place the next point. The segment solidifies into a 3D pipe.
5. Continue clicking to chain segments. **Right-click** (or press `Esc`) to finish the current run.

### Snapping

- Drawing near an existing joint **automatically snaps** to it (screen-space, ~28 px radius).
- When snapped, the status bar reads: `Snapped to joint (x, y, z)`.
- Snap works at any elevation — elevated joints snap correctly regardless of depth.

### Axis Locking

| Key | Lock |
|---|---|
| `X` | Restrict movement to the X axis only |
| `Y` | Restrict movement to the Y axis only |
| `Z` | Restrict movement to the Z axis only (vertical) |
| `F` | Free — no restriction (diagonal routing allowed) |

The active lock is highlighted in the bottom axis badge panel.

### Manual Dimensioning (keyboard entry)

1. Lock an axis (`X`, `Y`, or `Z`).
2. **Type a number** (e.g., `12`). The length buffer appears in the bottom bar.
3. Press **`Enter`** to commit — a segment exactly that long is drawn.
4. The tool is ready for the next segment immediately (no click needed).

**Example — draw a 12-inch horizontal then 8-inch vertical run:**
```
press X → type 12 → Enter
press Z → type 8  → Enter
right-click to finish
```

### Inferred drawing plane

When no axis is locked, the app automatically picks the best 3D plane to draw on:
- **Camera mostly sideways** → a vertical plane facing you (good for routing up walls).
- **Camera mostly top-down** → the horizontal ground plane Z = 0 (good for floor routing).

---

## 4. Selection — Object Mode vs Edit Mode

Plumber has two independent selection depths. Think of it like Blender: Object Mode selects whole objects; Edit Mode selects sub-elements.

### Object Mode (default)

- **Single-click** any part of a pipe → selects the **entire pipe group** (all joints + all segments).
- Selected objects pulse between **20% and 100% opacity** so you always know what is selected.
- Press **`Space`** to leave Draw mode and enter Select mode first, if needed.

### Edit Mode

- Press **`Tab`** to toggle between Object Mode and Edit Mode at any time.
- In Edit Mode, **single-click** selects only the **one joint or segment** under the cursor.
- The status bar confirms: `Edit Mode — Joint #2 selected` or `Edit Mode — Segment 1→2 selected`.

### Drill-Down Double-Click (fastest way in and out)

| Situation | Double-click result |
|---|---|
| Object Mode, pipe **already selected** | Enters Edit Mode + selects the joint/segment directly under cursor |
| Object Mode, pipe **not yet selected** | Same as single-click (selects the whole group) |
| Edit Mode, any click | Single-click selects sub-element; **double-click exits** back to Object Mode |

**Workflow example:**
```
1. Single-click pipe           → whole pipe group selected (Object Mode)
2. Double-click same pipe      → Edit Mode, the joint under cursor is selected
3. Single-click another joint  → moves selection to that joint (still in Edit Mode)
4. Double-click                → exits Edit Mode, whole group re-selected
```

### Multi-Selection

- **Shift + click** to add objects or sub-elements to the selection.
- **Click + drag** on empty space to draw a selection box (lasso-style bounding rectangle).
- **`Cmd/Ctrl + A`** selects all non-hidden objects in the scene.

---

## 5. Changing Color, Size & Fittings

### Changing pipe system color

Per-element color is fully supported — a single pipe group can have joints and segments in different colors.

**To recolor a single segment or joint:**
1. Single-click the pipe → Object Mode selection.
2. Double-click the same pipe → Edit Mode, sub-element selected.
3. Right-click the selected joint or segment → **Color** submenu.
4. Choose the system color (Cold Water — Blue, Hot Water — Red, etc.).
5. Only that one joint or segment changes color. All others are untouched.

**To recolor the entire pipe group:**
1. Single-click the pipe (Object Mode — all children selected).
2. Right-click → **Color** → pick a color.
3. All joints and segments in the group are painted the same color.

### Changing pipe diameter

1. Select any pipe (Object Mode or Edit Mode).
2. Right-click → **Size** → choose a Nominal Pipe Size (NPS).
3. The entire group's diameter updates.

> Available sizes: ¼", ½", ¾", 1", 1.5", 2", 2.5", 3", 3.5", 4", 5"

### Overriding a joint's fitting type

Fittings are the 3D geometry at each joint (elbow, tee, valve, etc.). Most are generated automatically, but you can override any joint manually.

1. **Enter Edit Mode** on a pipe (Tab, or double-click an already-selected pipe).
2. **Single-click the joint** you want to override (`Joint #N` shown in status bar).
3. **Click the desired card** in the **Left Sidebar — Fittings Catalog**:

| Card | Result geometry |
|---|---|
| **Auto** | Engine decides (coupling, elbow, tee, or cross based on connections) |
| **Elbow 90°** | Forced swept elbow |
| **Tee** | Three-way junction |
| **Cross** | Four-way junction |
| **Reducer** | Conical diameter transition |
| **Ball Valve** | Valve body + control wheel |
| **Faucet Socket** | Threaded terminal adapter (for fixture attachment) |

> **Fitting cards are greyed out when no joint is selected.** They become active only when a vertex (joint) is selected in Edit Mode.

### Auto-connect and automatic fitting assignment

When two pipes share the same endpoint coordinate, the engine automatically:
- Gives a **Tee** where 3 segments meet.
- Gives a **Cross** where 4+ segments meet.
- Gives an **Elbow** wherever a joint bends (any angle ≠ 180°).
- Gives a plain **coupling** on perfectly straight colinear joints.

---

## 6. Moving Objects

### Translate with gizmo

1. Select an object (pipe group, joint, segment, or structure).
2. A transform gizmo appears — drag its arrows to move along an axis.

### Move Mode (`M`)

1. Select the target.
2. Press **`M`** — the selected object tracks the mouse.
3. Press `X`, `Y`, or `Z` to lock movement to a single axis.
4. Click to confirm the new position. The engine reconnects all attached segments automatically.

---

## 7. Render Modes — Solid vs Wireframe

Press **`W`** to toggle at any time. The two render modes are completely independent of selection depth.

| | Solid Mode (default) | Wireframe Mode |
|---|---|---|
| **Pipes** | Full 3D hollow cylinders with wall thickness | Thin tube meshes (~12% of pipe radius) |
| **Joints** | Full fitting geometry (elbow, tee, sphere…) | Colored dots (~2.5× pipe radius) |
| **Selection pulse** | 20% → 100% opacity | 15% → 100% opacity (high contrast) |
| **Toolbar badge** | Light / Box icon | Dark / purple pencil icon |

> **Use Wireframe mode** when the 3D geometry is dense and you need to clearly see every joint and connection endpoint.

---

## 8. Reference Grids & Visual Aids

### Grids

| Grid | Plane | Key | Default |
|---|---|---|---|
| **Horizontal ground grid** | XY at Z = 0 | `Z` | Visible |
| **Vertical back-wall grid** | XZ at Y = 0 | `Y` | Hidden |
| **Vertical side-wall grid** | YZ at X = 0 | `X` | Hidden |

- Each grid cell = **1 inch**. Coarse accent lines every 10 inches.
- The X / Y keys serve double duty: they also lock the draw axis (see [Drawing Pipes](#3-drawing-pipes)).

### Axis Labels

Press **`H`** to toggle the XYZ axis label display:
- **Z (Blue)** = up (elevation)
- **X (Red)** = right
- **Y (Green)** = forward

### Guidelines

Temporary infinite lines extend from active nodes while drawing to indicate axis alignment projections. They disappear automatically when drawing is finished.

---

## 9. Architectural Structures (Floors & Walls)

Use the **Add Structure** tool in the toolbar to insert floors and walls into the scene.

| Structure | Shape | Default size |
|---|---|---|
| **Floor** | Horizontal slab | 10 × 10 inches |
| **Wall** | Vertical partition | 10 × 3 inches |

Once placed, structures are fully interactive objects:
- **Translate** — drag or use Move Mode (`M`).
- **Rotate** — use the gizmo rotation ring.
- **Scale** — drag the scale handles to resize.

Structures serve as visual reference bounds for routing pipes around walls and through floors. They are saved and restored with the scene automatically.

---

## 10. Undo, Redo & Auto-Save

| Action | How |
|---|---|
| **Undo last drawn point** | `Ctrl/Cmd + Z` while actively drawing — removes one segment point backward |
| **Undo completed state** | `Ctrl/Cmd + Z` after finishing a draw — restores the previous saved state |
| **Redo** | `Ctrl/Cmd + Shift + Z` |
| **Auto-save** | Happens automatically after every completed draw, deletion, or property change |
| **Auto-restore** | Reloading the browser tab fully restores the last saved scene |

> Granular drawing undo works inside an active draw session — it **pops one point at a time** without destroying the whole path.

---

## 11. Keyboard Shortcut Reference

| Key | Action |
|---|---|
| **P** | Draw mode (pipe routing) |
| **Space** | Select mode (exit draw) |
| **Tab** | Toggle **Object Mode ↔ Edit Mode** |
| **W** | Toggle **Solid ↔ Wireframe** render |
| **X** | Lock draw axis to X / toggle YZ reference grid |
| **Y** | Lock draw axis to Y / toggle XZ reference grid |
| **Z** | Lock draw axis to Z / toggle ground grid (XY) |
| **F** | Free axis (no lock) |
| **M** | Move / translate selected object |
| **C** | Center view on all geometry |
| **O** | Reset camera to isometric home |
| **H** | Toggle axis labels (XYZ) |
| **Enter** | Commit typed dimension / confirm active draw point |
| **Escape / Right-click** | Cancel / finish current draw |
| **Ctrl/Cmd + Z** | Undo |
| **Ctrl/Cmd + Shift + Z** | Redo |
| **Ctrl/Cmd + A** | Select all visible objects |
| **Shift + Click** | Add to selection (multi-select) |
| **Double-click** | Drill into Edit Mode (if already selected) / drill out (if in Edit Mode) |
