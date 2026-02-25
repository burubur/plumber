# Plumber — Code Health & Refactoring Plan

> Audience: developers and AI agents working on this codebase.  
> Goal: make every future change faster, safer, and easier to reason about.

---

## TL;DR — Current State

| File | Lines | Verdict |
|---|---|---|
| `InteractionManager.ts` | **2 015** | 🔴 God object — handles everything |
| `PlumberEngine.ts` | 457 | 🟡 Reasonable, but `initScene` is 250 lines |
| `PipeGenerator.ts` | 324 | 🟢 Focused |
| `StateManager.ts` | 272 | 🟢 Focused |
| `plumberStore.ts` | 67 | 🟢 Clean |

The single biggest risk to AI-assisted development is **`InteractionManager.ts`**. At 2 000 lines it holds:
- Drawing logic (pipe routing, snapping, axis locking, dimension input)
- Selection logic (click-count dispatch, sub-element picking, multi-select)
- Blink/pulse animation
- Keyboard shortcuts (500+ lines in a single `onKeyDown`)
- Pipe property updates and mesh rebuild
- Camera helpers
- Auto-connect / junction fitting logic

When an AI agent has to reason about a change, it must hold the entire file in context. That is slow and error-prone.

---

## Priority 1 — Split `InteractionManager.ts` into focused files

Each proposed file is a single concern with a clear public surface. Extract them in this order (each is independent).

### 1a. `SelectionManager.ts` (~300 lines)

**What moves here:**
- `selectedElements` array + its type
- `activeBlinkingMeshes` + `update()` blink loop
- `updateSelectionState()`
- `resolveWireframeHit()`
- `selectSubElement()` / `selectWholeGroup()` / `selectClosestVertex()`
- Click-count state (`clickCount`, `lastClickTime`)

**Public API:**
```ts
class SelectionManager {
  readonly selectedElements: SelectedElement[];
  update(): void;                           // called every frame
  onPointerDown(event, intersects, allPipes): void;
  clear(): void;
  getSelectedGroups(): THREE.Group[];
}
```

**Why:** Selection is the most frequently modified concern (last 3 sessions all touched it). Isolating it means the file is ~300 lines, an AI agent can read it completely in one pass, and changes are safe by construction.

---

### 1b. `DrawingManager.ts` (~350 lines)

**What moves here:**
- `drawState` (points, allPipes, preview mesh)
- `onPointerMove` draw-path logic
- `finalizeCurrentPipe()`
- `snapToNearbyJoint()`
- `autoConnectPipes()`
- `buildInfiniteLine()` / guide-line management
- `getIntersectPoint()` (plane selection + axis locking)

**Public API:**
```ts
class DrawingManager {
  readonly allPipes: THREE.Group[];
  onPointerMove(event): void;
  onPointerUp(event): void;
  finalize(): void;
  undo(): void;
}
```

**Why:** `getIntersectPoint()` alone is 185 lines (the YZ/XZ plane logic). It never needs to be read when working on selection or keyboard shortcuts.

---

### 1c. `KeyboardManager.ts` (~200 lines)

**What moves here:**
- The entire `onKeyDown` handler (~500 lines → shrinks to ~200 after draw/select logic moves)
- Axis-lock badge updates
- Tab / W / M / O / C / H / P / Space key handlers

**Why:** `onKeyDown` is currently 500 lines. It's the second most common place changes land (mode toggles, new shortcuts). At 200 lines it's trivial for an AI to read fully.

---

### 1d. `PipePropertiesManager.ts` (~120 lines)  

**What moves here:**
- `handlePipePropertiesUpdate()` (currently lines 1910–2013)
- Selection-preservation logic after rebuild

**Why:** This was last session's main target. It's self-contained and currently buried at the very bottom of a 2000-line file.

---

## Priority 2 — Lift inline helpers to class-level methods

Currently several helpers are **closures defined inside** `onPointerDown` and `onKeyDown`. This means:
- They can't be tested independently
- An AI must read the entire parent function to discover them
- They capture `event`, `hitObj`, `targetGroup` as closure variables — invisible dependencies

```ts
// ❌ Current: closure inside onPointerDown (hidden dependency on `targetGroup`)
const selectSubElement = () => { ... uses targetGroup ... };

// ✅ Better: class method with explicit parameters
private selectSubElement(targetGroup: THREE.Group, hitObj: THREE.Mesh, shiftKey: boolean): void
```

Files affected: `onPointerDown` (3 closures), `onKeyDown` (1 closure), `autoConnectPipes` (1 closure).

---

## Priority 3 — Add a shared types file

Right now types like `SelectedElement` are inlined in `InteractionManager.ts`. Every file that touches selection must import from a 2000-line file. Extract to:

```ts
// src/engine/types.ts
export type SelectionType = 'vertex' | 'edge' | 'structure' | 'guide';

export interface SelectedElement {
  pipeGroup?: THREE.Group;
  type: SelectionType;
  index?: number;
  startIndex?: number;
  endIndex?: number;
  object?: THREE.Mesh | THREE.Points;
}

export interface DrawState {
  points: THREE.Vector3[];
  allPipes: THREE.Group[];
  previewMesh: THREE.Mesh | null;
}
```

**Why:** When an AI agent modifies `SelectedElement`, it currently has to find the type buried in the middle of `InteractionManager.ts`. A dedicated `types.ts` is the first file to read, always.

---

## Priority 4 — Document `userData` contracts

Every pipe child mesh uses `userData` as a loose property bag, but the shape is never formally declared:

```ts
// Current: inferred from usage, discoverable only by reading PipeGenerator.ts
child.userData.type          // 'vertex' | 'edge'
child.userData.index         // vertex index
child.userData.startIndex    // edge start vertex
child.userData.endIndex      // edge end vertex
child.userData.isWireframeVisual  // boolean
child.userData.isStructure   // boolean
```

Add this as a JSDoc type comment at the top of `PipeGenerator.ts` and `types.ts`:

```ts
/**
 * userData shape for every mesh child inside a pipe group (THREE.Group).
 * Set by PipeGenerator.createStraightPipeMesh().
 */
export interface PipeMeshUserData {
  type: 'vertex' | 'edge';
  index?: number;           // vertex index in the source points array
  startIndex?: number;      // edge: index of start vertex
  endIndex?: number;        // edge: index of end vertex
  isWireframeVisual?: boolean; // true = thin wireframe sibling, false/absent = solid mesh
}

/** userData shape for structural objects (walls, floors). */
export interface StructureUserData {
  isStructure: true;
  type: 'structure';
}
```

**Why:** The `userData` duck-typing is the most common source of confusion when an AI makes a change — it has to grep across files to discover what properties exist.

---

## Priority 5 — Simplify `initScene` in `PlumberEngine.ts`

`initScene()` is 250 lines handling: renderer init, camera, controls, orbit, pan, zoom, pinch, three-finger, cmd-swipe, resize. Extract trackpad/mouse event setup into:

```ts
private initCameraControls(): void  // ~100 lines of gesture math
private initRenderer(): void        // ~30 lines
```

---

## What NOT to change

- **`PipeGenerator.ts`** — already focused and well-structured. Don't touch.
- **`StateManager.ts`** — clean save/restore. Don't touch.
- **`plumberStore.ts`** — tiny and clear. The store is the right size.
- **Vue components** — all reasonable sizes. No refactoring needed.

---

## Recommended execution order

```
1. Create src/engine/types.ts                      — 30 min, zero risk
2. Extract SelectionManager.ts                     — 2 hrs, high value
3. Lift closures to class methods in IM.ts         — 1 hr, medium risk  
4. Extract DrawingManager.ts                       — 2 hrs, high value
5. Extract KeyboardManager.ts                      — 1 hr, low risk
6. Extract PipePropertiesManager.ts                — 30 min, zero risk
7. Split initScene in PlumberEngine.ts             — 1 hr, low risk
```

**Do steps 1 and 6 first** — they are pure extractions with zero behaviour change and immediately improve the next AI session.

---

## How this helps AI agents

| Pain today | After refactor |
|---|---|
| Must read 2000 lines to understand selection | Read 300-line `SelectionManager.ts` |
| Helper functions have invisible closure dependencies | All helpers have explicit typed parameters |
| `userData` shape must be inferred by grep | Declared in `types.ts`, always visible |
| Changing keyboard shortcuts requires reading 500-line function | Read 200-line `KeyboardManager.ts` |
| `handlePipePropertiesUpdate` buried at line 1910 | Top of `PipePropertiesManager.ts` |
| Type `SelectedElement` hidden in middle of big file | Imported from `types.ts` |
