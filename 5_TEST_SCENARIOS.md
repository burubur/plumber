# Test Scenarios: Plumber (30-Minute Prototype)

## Environment Preparation
The system relies entirely on native browser functionality. Tests are to be conducted manually using the latest version of Google Chrome or Safari. No automated test framework (e.g., Playwright) is required for the 30-minute prototype.

## Scenario 1: Scene Initialization & Navigation
**Objective:** Verify that the 3D scene renders and controls are responsive.
1. Serve the directory via an HTTP server (e.g., `python3 -m http.server 8000`).
2. Open `http://localhost:8000` in the browser.
3. **Assert:** A gray/white 3D canvas is visible with a dark 50x50 grid in the center.
4. **Assert:** A UI overlay with the title "Plumber Prototype" and tool buttons (Select, Draw, Undo, Redo, etc.) are visible.
5. Click and drag the mouse on the canvas.
6. **Assert:** The camera orbits smoothly around the grid center.
7. Scroll the mouse wheel.
8. **Assert:** The camera zooms in and out.

## Scenario 2: Drawing a Single Pipe Segment
**Objective:** Verify that Raycasting appropriately computes 3D coordinates and creates a pipe between two clicks.
1. Click anywhere on the visible floor grid.
2. **Assert:** A visual indicator (e.g., a small red ball) appears exactly where clicked. The UI status text changes to indicate it is waiting for an End Point.
3. Click a different location on the floor grid.
4. **Assert:** A 3D cylindrical tube (pipe) renders, connecting Point A and Point B.
5. **Assert:** The start point indicator (red ball) disappears from the screen.
6. **Assert:** The application state resets, allowing another pipe to be drawn immediately.

## Scenario 3: UI Interference
**Objective:** Verify that clicking UI elements does not trigger the 3D Raycaster drawing state.
1. Click the "Undo" button in the overlay UI.
2. **Assert:** A pipe starting point is *not* created beneath the mouse cursor in the 3D scene.

## Scenario 4: Undo/Redo Memory Management
**Objective:** Verify that undoing operations safely un-renders pipes and redoing restores them.
1. Draw 3 distinct pipe segments (6 clicks).
2. Click the "Undo" button (or press `Ctrl+Z`).
3. **Assert:** The last pipe segment instantly disappears from the screen.
4. Click the "Redo" button (or press `Ctrl+Y`).
5. **Assert:** The undone pipe segment is successfully restored.
6. **Assert:** Console log handles geometry `.dispose()` gracefully without WebGL memory leaks during undo operations.

## Scenario 5: Component Selection and Deletion
**Objective:** Verify that single components can be selected and subsequently deleted.
1. Draw a pipe consisting of three connected segments (4 points).
2. Enter Select Mode. Click a single middle pipe segment.
3. Press `Backspace` or `Delete`.
4. **Assert:** The selected segment disappears.
5. **Assert:** The two previously connected spherical nodes remain on the canvas, independent.
6. Press `Ctrl+Z` to undo the deletion and verify the segment reconnects properly.

## Scenario 6: Injecting Advanced Plumbing Fittings
**Objective:** Verify that users can morph standard nodes into advanced fittings like valves and elbows.
1. Draw a single pipe with two distinct points.
2. Enter Select Mode. Click on the starting joint (sphere node).
3. **Assert:** A "Fitting" interface panel appears near the bottom containing options like `Valve`, `Tee`, and `90° Elbow`.
4. Click `Valve`.
5. **Assert:** The sphere geometry shifts into a custom 3D mesh depicting a valve (e.g. body and handwheel).
6. Click `Clear` on the fitting panel.
7. **Assert:** The valve transforms back into a standard sphere joint.
