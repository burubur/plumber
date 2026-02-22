# Product Brief: Plumber

## 1. Executive Summary
**Plumber** is a lightweight, intuitive 3D modeling application designed specifically for Mechanical, Electrical, and Plumbing (MEP) design. While traditional CAD and BIM software (like Revit or AutoCAD MEP) are incredibly powerful, they are often steep in their learning curves, bulky, and overkill for rapid prototyping, quick visualization, or small-to-medium contractors. 

Plumber brings the accessibility, simplicity, and "push-pull" intuitive nature of SketchUp strictly into the domain of MEP engineering. It allows users to quickly sketch, route, and visualize pipes, HVAC ducts, and electrical conduits in 3D space with an interface that gets out of the way.

## 2. Target Audience
- **Small to Medium Contractors:** Plumbing, HVAC, and Electrical contractors who need to quickly mock up a system for a client pitch, material estimation, or installation guide without hiring a dedicated BIM manager.
- **Architects & Interior Designers:** Professionals who need to quickly allocate space for MEP services in their conceptual models.
- **DIYers & Homeowners:** Individuals planning bathroom remodels or basement finishes who need to visualize pipe routing and clearances.
- **MEP Engineering Students:** A learning tool for understanding 3D spatial routing without the friction of enterprise software.

## 3. Core Problems Solved
- **Complexity Overload:** Enterprise BIM tools require days to learn. Plumber requires minutes.
- **Slow Iteration:** Drawing a simple pipe route in 3D CAD often involves setting up planes and complex parameters. Plumber's "draw-and-drag" approach is instantaneous.
- **Lack of Dedicated, Simple MEP Tools:** SketchUp is great for architecture but requires rigid extensions to do passable MEP. Plumber is MEP-native from the ground up.

## 4. Key Capabilities & Core Features
**Phase 1: Minimum Viable Product (MVP)**
- **Basic Architectural Shelling:** Simple, dedicated tools to draw Floors and Walls (with configurable thickness) to establish spatial context for your MEP routing.
- **Predefined Fixtures:** Essential, repetitive objects ready to drop into the model with precise connection points (Toilets, Shower Areas, Washbasins, Kitchen Sinks, Laundry Machines).
- **Real-World Plumbing Fittings:** Instead of generic smooth pipes, the system dynamically inserts mathematically and visually accurate plumbing fittings (e.g., **90° Elbows, 45° Elbows, T-Junctions (Tees), and Reducers**) where pipes turn or intersect, matching real-world pipe installation physics.
- **Smart 3D Routing:** Users click point A and point B in 3D space. The software automatically handles the perpendicular routing and automatically resolves the correct fitting depending on the angle and intersection type.
- **MEP-Specific Snapping:** Intelligent grid snapping that understands standard clearances and slopes (e.g., standard slope for drainage pipes).
- **Parametric Components:** Instead of drawing cylinders, users draw "Pipes" with properties (diameter, material—PVC, Copper, Steel).
- **Basic Clashing Warnings:** Simple visual feedback (e.g., turning red) if a pipe intersects a duct or another pipe.
- **Bill of Materials (BOM) Generation:** Automatically count linear meters of pipe/duct and the exact number of fittings (90° elbows, 45° elbows, tees) used in the model.

**Phase 2: Fast-Follow**
- **Import/Export:** Import architectural shells (OBJ, STL, simple IFC) to route MEP *inside* an existing building.
- **Ductwork & Electrical:** Expand beyond plumbing to include rectangular HVAC ducts (with precise transitions) and electrical cable trays.
- **Expanded Catalogs:** A wider variety of dimensionally accurate fixtures (HVAC terminals, breaker boxes, industrial pumps, specialty valves).

## 5. User Experience (UX) & Interface
- **Minimalist UI:** A clean, uncluttered canvas similar to modern web-based design tools (e.g., Figma or Spline). Toolbars are contextual.
- **Keyboard Shortcuts first:** "P" for pipe, "D" for duct, spacebar for select. 
- **View Cube & Orbit:** Standard, familiar 3D navigation (pan, orbit, zoom) that users of any 3D software will instantly recognize.

## 6. Technical Architecture (Proposed)
- **Environment:** Web-first application (accessible anywhere) or lightweight Desktop app via Tauri/Electron.
- **3D Engine:** Three.js / WebGL for rendering the scene in the browser, offering high performance for drawing complex geometric meshes.
- **Framework:** Vue.js or React for the surrounding UI, property panels, and state management.

## 7. Success Metrics
- **Time to First Route:** How quickly can a new user draw their first 3 bends of a pipe? (Goal: under 60 seconds).
- **Export Rate:** Number of models successfully generating BOMs or exporting to standardized formats for actual use cases.
