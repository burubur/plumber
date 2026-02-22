# Test Scenarios: Plumber (30-Minute Prototype)

## Environment Preparation
The system relies entirely on native browser functionality. Tests are to be conducted manually using the latest version of Google Chrome or Safari. No automated test framework (e.g., Playwright) is required for the 30-minute prototype.

## Scenario 1: Scene Initialization & Navigation
**Objective:** Verify that the 3D scene renders and controls are responsive.
1. Serve the directory via an HTTP server (e.g., `python3 -m http.server 8000`).
2. Open `http://localhost:8000` in the browser.
3. **Assert:** A gray/white 3D canvas is visible with a dark 50x50 grid in the center.
4. **Assert:** A UI overlay with the title "Plumber Prototype" and a "Clear Canvas" button is visible.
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
1. Click the "Clear Canvas" button in the overlay UI.
2. **Assert:** A pipe starting point is *not* created beneath the mouse cursor in the 3D scene.

## Scenario 4: Clearing the Canvas (Memory Management)
**Objective:** Verify that the canvas can be cleared and WebGL memory is freed.
1. Draw 3 distinct pipe segments (6 clicks).
2. Click the "Clear Canvas" button.
3. **Assert:** All pipes instantly disappear from the screen.
4. **Assert:** State resets, and the text reads "Format cleared."
5. **Assert:** Console log (if developer tools are open) handles geometry `.dispose()` without throwing WebGL errors.
