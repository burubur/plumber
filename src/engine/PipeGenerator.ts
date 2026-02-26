import * as THREE from 'three';

export interface PipeMetaMap {
    vertex: {
        [index: number]: {
            color?: string;
            fitting?: string;
            crossDirIn?: THREE.Vector3;
            crossDirOut?: THREE.Vector3;
            elbowGap?: boolean;
            /** Unit vectors pointing AWAY from tee/cross junction along each arm (auto-set by autoConnectPipes). */
            teeDirs?: THREE.Vector3[];
        }
    };
    edge: { [index: number]: { color?: string } };
}

export function getPipeMaterial(hexColor: string) {
    return new THREE.MeshStandardMaterial({
        color: new THREE.Color(hexColor),
        roughness: 0.3,
        metalness: 0.1,
        transparent: true,
        opacity: 1.0,
        side: THREE.DoubleSide
    });
}

// ─── Realistic hollow tee / wye junction ──────────────────────────────────────
//
// Handles both T-duct (standard tee) and Y-duct (wye) automatically:
//  • T-duct: two of the arms are nearly anti-parallel (they form the straight
//    "run"); the third arm is the "branch". Detected when min dot-product < -0.7.
//  • Y-duct (wye): no two arms are anti-parallel — all ~120° apart.
//
// Geometry (same for both types — actual angles come from the stored arm dirs):
//  1. Three (or four for cross) hollow annular stub tubes, each oriented along
//     its actual pipe direction, extending out from the junction centre.
//  2. A flat annular end-cap at each mouth so the bore hole is visible.
//  3. A wider hollow collar ring at each mouth (the socket hub real fittings have).
//  4. A central sphere hub covering the junction area between all arms.
//
function buildJunction(
    dirs: THREE.Vector3[],  // unit vectors pointing AWAY from junction, one per arm
    pipeRadius: number,
    mat: THREE.Material
): THREE.Group {
    const group = new THREE.Group();
    const WALL = Math.max(0.02, pipeRadius * 0.15);
    const outerR = pipeRadius + WALL;
    const innerR = pipeRadius;
    const ARM = pipeRadius * 1.6;   // stub length from centre to mouth
    const COLLAR = pipeRadius * 0.45;  // collar ring length at each mouth

    // ── Auto-detect type ────────────────────────────────────────────────────
    let minDot = 1.0;
    for (let a = 0; a < dirs.length - 1; a++)
        for (let b = a + 1; b < dirs.length; b++)
            minDot = Math.min(minDot, dirs[a]!.dot(dirs[b]!));
    // T-duct: two arms nearly anti-parallel (dot < -0.7, angle > 135°)
    // Y-duct: all spread roughly equally (dot ≈ -0.5 for 120°)
    const ductType = minDot < -0.7 ? 'tee' : 'wye';
    void ductType; // currently drives same geometry, kept for future differentiation

    // ── Helper: make a hollow annular THREE.Shape ────────────────────────────
    const annulus = (outer: number, inner: number) => {
        const s = new THREE.Shape();
        s.absarc(0, 0, outer, 0, Math.PI * 2, false);
        const h = new THREE.Path();
        h.absarc(0, 0, inner, 0, Math.PI * 2, true);
        s.holes.push(h);
        return s;
    };

    const armShape = annulus(outerR, innerR);
    const collarShape = annulus(outerR * 1.18, innerR);

    const Z = new THREE.Vector3(0, 0, 1); // default extrude axis

    dirs.forEach(rawDir => {
        const d = rawDir.clone().normalize();

        // ── Arm stub: hollow annular tube from centre outward ────────────────
        const armGeo = new THREE.ExtrudeGeometry(armShape,
            { depth: ARM, bevelEnabled: false, curveSegments: 20 });
        const arm = new THREE.Mesh(armGeo, mat);
        // Align Z → d (handle the degenerate case where d ≈ -Z)
        if (d.dot(Z) > -0.9999) {
            arm.quaternion.setFromUnitVectors(Z, d);
        } else {
            arm.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
        }
        group.add(arm);

        const mouthPos = d.clone().multiplyScalar(ARM);

        // ── Flat annular end-cap (reveals bore hole at the mouth) ────────────
        const capGeo = new THREE.ShapeGeometry(annulus(outerR, innerR), 24);
        const cap = new THREE.Mesh(capGeo, mat);
        cap.position.copy(mouthPos);
        if (d.dot(Z) > -0.9999) {
            cap.quaternion.setFromUnitVectors(Z, d);
        } else {
            cap.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
        }
        group.add(cap);

        // ── Collar ring at the mouth (wider socket hub) ──────────────────────
        const colGeo = new THREE.ExtrudeGeometry(collarShape,
            { depth: COLLAR, bevelEnabled: false, curveSegments: 24 });
        colGeo.translate(0, 0, -COLLAR / 2);
        const collar = new THREE.Mesh(colGeo, mat);
        collar.position.copy(mouthPos);
        if (d.dot(Z) > -0.9999) {
            collar.quaternion.setFromUnitVectors(Z, d);
        } else {
            collar.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
        }
        group.add(collar);
    });

    // ── Central sphere hub covers the junction gap between all arm stubs ─────
    const hubGeo = new THREE.SphereGeometry(outerR * 1.2, 24, 16);
    const hubMesh = new THREE.Mesh(hubGeo, mat);
    group.add(hubMesh);

    return group;
}

// ─── Realistic hollow elbow ────────────────────────────────────────────────────
//
// A real plumbing elbow is a toroidal arc segment:
//  • The pipe wall sweeps a circular arc whose radius (bendRadius) ≈ 1.5× pipe radius.
//  • Cross-section: hollow annulus — outerR = pipeRadius + wall, innerR = pipeRadius.
//  • Both open mouths: flat annular end-cap so the bore hole is visible at each end.
//  • A slightly wider collar ring sits at each end (the socket hub real elbows have).
//
// Geometry math:
//  Given dirIn (unit vector pointing INTO the joint along the incoming pipe) and
//  dirOut (unit vector pointing OUT along the outgoing pipe):
//  1. The bend bisector  b = normalize(dirIn - dirOut) points toward the arc centre.
//  2. Arc centre offset C = b × (bendRadius / sin(halfAngle)).
//  3. The arc sweeps from startPoint (where the incoming arm is tangent) to endPoint.
//  4. The frame (arcX, arcY) in the bending plane drives the parametric arc position.
//
function buildElbow(
    dirIn: THREE.Vector3,   // unit vec pointing INTO the elbow from incoming pipe
    dirOut: THREE.Vector3,  // unit vec pointing OUT of the elbow into outgoing pipe
    pipeRadius: number,
    mat: THREE.Material
): THREE.Group {
    const group = new THREE.Group();
    const WALL = Math.max(0.02, pipeRadius * 0.15);
    const outerR = pipeRadius + WALL;
    const innerR = pipeRadius;

    // ── 1. Compute circular arc parameters ──────────────────────────────────
    const bendRadius = pipeRadius * 1.5; // Standard short-radius elbow

    // Half-angle of the elbow (between each arm and the bisector)
    const cosA = THREE.MathUtils.clamp(dirIn.dot(dirOut.clone().negate()), -1, 1);
    const halfA = Math.acos(cosA) / 2;

    // Bisector points from the corner toward the arc centre
    const bisector = dirIn.clone().sub(dirOut).normalize();
    if (bisector.lengthSq() < 0.001) {
        bisector.copy(dirIn).cross(new THREE.Vector3(0, 0, 1)).normalize();
        if (bisector.lengthSq() < 0.001) bisector.set(1, 0, 0);
    }

    const sinHalf = Math.max(0.001, Math.sin(halfA));
    const arcCenter = bisector.clone().multiplyScalar(bendRadius / sinHalf);
    const totalAngle = Math.PI - 2 * halfA;   // total sweep of the elbow

    // Tangent points where the arc meets each pipe arm
    const startPoint = dirIn.clone().multiplyScalar(-bendRadius * Math.cos(halfA));
    const endPoint = dirOut.clone().multiplyScalar(bendRadius * Math.cos(halfA));

    // Bending-plane normal (axis of the toroid)
    const bendPlaneNormal = new THREE.Vector3().crossVectors(dirIn, dirOut).normalize();
    if (bendPlaneNormal.lengthSq() < 0.001) return group; // collinear — no elbow needed

    // Orthogonal frame within the bending plane
    const arcX = startPoint.clone().sub(arcCenter).normalize();
    const arcY = new THREE.Vector3().crossVectors(bendPlaneNormal, arcX).normalize();

    // ── 2. Parametric helpers ────────────────────────────────────────────────
    const arcPoint = (t: number): THREE.Vector3 =>
        arcCenter.clone()
            .add(arcX.clone().multiplyScalar(Math.cos(t) * bendRadius))
            .add(arcY.clone().multiplyScalar(Math.sin(t) * bendRadius));

    const arcTangent = (t: number): THREE.Vector3 =>
        arcX.clone().multiplyScalar(-Math.sin(t))
            .add(arcY.clone().multiplyScalar(Math.cos(t)))
            .normalize();

    // ── 3. Hollow tube sweep ─────────────────────────────────────────────────
    // Manually build BufferGeometry: for every longitudinal step, output one
    // outer ring and one inner ring of vertices, then stitch quads.
    const STEPS = Math.max(20, Math.ceil(totalAngle / (Math.PI / 2) * 28));
    const RING_SEGS = 20;
    const ringStride = (RING_SEGS + 1) * 2; // vertices per step (outer + inner interleaved)

    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let s = 0; s <= STEPS; s++) {
        const t = (s / STEPS) * totalAngle;
        const cen = arcPoint(t);

        // Radial frame at this step: X from arc-centre to cen, Y perp in bending plane
        const radialX = cen.clone().sub(arcCenter).normalize();
        const radialY = new THREE.Vector3().crossVectors(arcTangent(t), radialX).normalize();

        for (let r = 0; r <= RING_SEGS; r++) {
            const phi = (r / RING_SEGS) * Math.PI * 2;
            const cosP = Math.cos(phi);
            const sinP = Math.sin(phi);
            const radDir = radialX.clone().multiplyScalar(cosP).add(radialY.clone().multiplyScalar(sinP));

            // Outer vertex (normal pointing outward)
            const op = cen.clone().add(radDir.clone().multiplyScalar(outerR));
            positions.push(op.x, op.y, op.z);
            normals.push(radDir.x, radDir.y, radDir.z);
            uvs.push(r / RING_SEGS, s / STEPS);

            // Inner vertex (normal pointing inward)
            const ip = cen.clone().add(radDir.clone().multiplyScalar(innerR));
            positions.push(ip.x, ip.y, ip.z);
            normals.push(-radDir.x, -radDir.y, -radDir.z);
            uvs.push(r / RING_SEGS, s / STEPS);
        }
    }

    for (let s = 0; s < STEPS; s++) {
        for (let r = 0; r < RING_SEGS; r++) {
            const b = s * ringStride + r * 2;
            const nb = b + ringStride;  // next step, same r

            // Outer face (CCW when viewed from outside)
            indices.push(b, nb, b + 2);
            indices.push(nb, nb + 2, b + 2);

            // Inner face (CW when viewed from outside = CCW from inside)
            indices.push(b + 1, b + 3, nb + 1);
            indices.push(nb + 1, b + 3, nb + 3);
        }
    }

    const tubeGeo = new THREE.BufferGeometry();
    tubeGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    tubeGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    tubeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    tubeGeo.setIndex(indices);
    group.add(new THREE.Mesh(tubeGeo, mat));

    // ── 4. Annular end-caps (show the hollow bore at both mouths) ────────────
    const addAnnularCap = (center: THREE.Vector3, faceNormal: THREE.Vector3) => {
        const shp = new THREE.Shape();
        shp.absarc(0, 0, outerR, 0, Math.PI * 2, false);
        const hole = new THREE.Path();
        hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
        shp.holes.push(hole);

        const geo = new THREE.ShapeGeometry(shp, 24);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), faceNormal.clone().normalize());
        mesh.position.copy(center);
        group.add(mesh);
    };

    addAnnularCap(startPoint, dirIn.clone().negate()); // faces back along incoming pipe
    addAnnularCap(endPoint, dirOut.clone());          // faces forward along outgoing pipe

    // ── 5. Collar hubs at each mouth (wider band like real elbow sockets) ────
    const COLLAR_LEN = pipeRadius * 0.45;
    const COLLAR_OUTER = outerR * 1.18;

    const addCollar = (center: THREE.Vector3, axis: THREE.Vector3) => {
        const shp = new THREE.Shape();
        shp.absarc(0, 0, COLLAR_OUTER, 0, Math.PI * 2, false);
        const hole = new THREE.Path();
        hole.absarc(0, 0, innerR, 0, Math.PI * 2, true);
        shp.holes.push(hole);

        const geo = new THREE.ExtrudeGeometry(shp, {
            depth: COLLAR_LEN,
            bevelEnabled: false,
            curveSegments: 24,
        });
        geo.translate(0, 0, -COLLAR_LEN / 2);

        const mesh = new THREE.Mesh(geo, mat);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis.clone().normalize());
        mesh.position.copy(center);
        group.add(mesh);
    };

    addCollar(startPoint, dirIn.clone().negate()); // opens toward incoming pipe
    addCollar(endPoint, dirOut.clone());          // opens toward outgoing pipe

    return group;
}

/**
 * Builds a complete pipe group from a polyline of world points.
 * Each vertex auto-detects whether it needs a joint, elbow, tee, cross, or special fitting.
 * Straight segments are hollow-extruded annular tubes.
 */
export function createStraightPipeMesh(
    points: THREE.Vector3[],
    hexColor: string,
    radius: number,
    metaMap: PipeMetaMap = { vertex: {}, edge: {} }
): THREE.Group {
    const group = new THREE.Group();
    // @ts-ignore - custom property
    group.sourcePoints = points.map(p => p.clone());
    // @ts-ignore
    group.materialColor = hexColor;
    // @ts-ignore
    group.pipeRadius = radius;
    // @ts-ignore
    group.metaMap = metaMap;

    // Hollow annular cross-section for straight segments
    const shape = new THREE.Shape();
    shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
    const holePath = new THREE.Path();
    const wallThickness = Math.max(0.02, radius * 0.15);
    holePath.absarc(0, 0, radius - wallThickness, 0, Math.PI * 2, true);
    shape.holes.push(holePath);

    // Unit-length extruded tube; scaled per segment in Z
    const edgeGeo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 16 });
    edgeGeo.translate(0, 0, -0.5);

    for (let i = 0; i < points.length; i++) {
        const vColor = metaMap.vertex[i]?.color || hexColor;
        let vFitting = metaMap.vertex[i]?.fitting || 'joint';

        const dirIn = new THREE.Vector3();
        const dirOut = new THREE.Vector3();

        const crossDirIn = metaMap.vertex[i]?.crossDirIn;
        const crossDirOut = metaMap.vertex[i]?.crossDirOut;

        if (vFitting === 'joint' && i > 0 && i < points.length - 1) {
            dirIn.subVectors(points[i]!, points[i - 1]!).normalize();
            dirOut.subVectors(points[i + 1]!, points[i]!).normalize();
            if (dirIn.dot(dirOut) < 0.99) vFitting = 'elbow';
        } else if (vFitting === 'elbow90' || vFitting === 'elbow') {
            vFitting = 'elbow';
            if (i > 0 && i < points.length - 1) {
                dirIn.subVectors(points[i]!, points[i - 1]!).normalize();
                dirOut.subVectors(points[i + 1]!, points[i]!).normalize();
            } else if (crossDirIn && crossDirOut) {
                dirIn.copy(crossDirIn);
                dirOut.copy(crossDirOut);
            } else if (i === 0 && points.length > 1) {
                dirOut.subVectors(points[1]!, points[0]!).normalize();
                dirIn.copy(dirOut).negate();
            } else if (points.length > 1) {
                dirIn.subVectors(points[i]!, points[i - 1]!).normalize();
                dirOut.copy(dirIn).negate();
            } else {
                dirIn.set(1, 0, 0);
                dirOut.set(0, 1, 0);
            }
        }

        // Suppress elbow if arms are too short for the bend to fit
        if (vFitting === 'elbow') {
            const bSize = radius * 1.5;
            const d1 = i > 0 ? points[i]!.distanceTo(points[i - 1]!) : Infinity;
            const d2 = i < points.length - 1 ? points[i]!.distanceTo(points[i + 1]!) : Infinity;
            if (d1 < bSize || d2 < bSize) vFitting = 'joint';
        }

        const mat = getPipeMaterial(vColor);
        let jointGeo;
        let mesh: THREE.Object3D | undefined;

        if (vFitting === 'valve') {
            mesh = new THREE.Group();
            const body = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.5, 16, 16), mat);
            const wheelMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
            const wheel = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.8, radius * 0.3, 8, 16), wheelMat);
            wheel.position.y = radius * 1.5;
            wheel.rotation.x = Math.PI / 2;
            (mesh as THREE.Group).add(body);
            (mesh as THREE.Group).add(wheel);

        } else if (vFitting === 'reducer') {
            jointGeo = new THREE.ConeGeometry(radius * 1.5, radius * 3, 16);
            mesh = new THREE.Mesh(jointGeo, mat);
            if (i < points.length - 1 && points[i + 1]!) {
                (mesh as THREE.Mesh).lookAt(points[i + 1]!);
            } else if (i > 0 && points[i - 1]!) {
                (mesh as THREE.Mesh).lookAt(points[i - 1]!);
                mesh.rotateX(Math.PI);
            }

        } else if (vFitting === 'faucetSocket') {
            mesh = new THREE.Group();
            const pvcCollar = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.5, radius * 1.5, radius * 1.2, 16), mat);
            pvcCollar.rotateX(Math.PI / 2);
            const threadMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7, metalness: 0.8 });
            const threadBase = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.9, radius * 0.9, radius * 1.8, 16), threadMat);
            threadBase.rotateX(Math.PI / 2);
            threadBase.position.z = radius * 1.5;
            for (let r = 0; r < 4; r++) {
                const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.92, radius * 0.05, 8, 16), threadMat);
                ring.position.z = radius * 0.9 + (r * radius * 0.3);
                (mesh as THREE.Group).add(ring);
            }
            (mesh as THREE.Group).add(pvcCollar);
            (mesh as THREE.Group).add(threadBase);
            if (i > 0 && points[i - 1]!) {
                (mesh as THREE.Group).lookAt(points[i]!.clone().add(dirIn));
            } else if (i < points.length - 1 && points[i + 1]!) {
                (mesh as THREE.Group).lookAt(points[i]!.clone().sub(dirOut));
            }

        } else if (vFitting === 'elbow') {
            // ── Realistic hollow toroidal elbow ──────────────────────────────
            mesh = buildElbow(dirIn, dirOut, radius, mat);

        } else if (vFitting === 'tee' || vFitting === 'cross') {
            // ── Auto-oriented T-duct / Y-duct junction ────────────────────────
            // Prefer stored arm directions from autoConnectPipes; fall back to
            // axis-aligned stubs if the node was placed manually.
            const storedDirs: THREE.Vector3[] | undefined = metaMap.vertex[i]?.teeDirs;
            let junctionDirs: THREE.Vector3[];
            if (storedDirs && storedDirs.length >= 3) {
                junctionDirs = storedDirs.map(d => d.clone().normalize());
            } else if (vFitting === 'cross') {
                // Fallback: axis-aligned cross
                junctionDirs = [
                    new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0),
                    new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, -1, 0),
                ];
            } else {
                // Fallback: axis-aligned tee
                junctionDirs = [
                    new THREE.Vector3(1, 0, 0), new THREE.Vector3(-1, 0, 0),
                    new THREE.Vector3(0, 1, 0),
                ];
            }
            mesh = buildJunction(junctionDirs, radius, mat);

        } else {
            // Invisible sphere for double-click hit detection
            jointGeo = new THREE.SphereGeometry(radius * 1.1, 8, 8);
            mesh = new THREE.Mesh(jointGeo, new THREE.MeshBasicMaterial({ color: 0xff0000, visible: false }));
        }

        if (mesh) {
            mesh.position.copy(points[i]!);
            mesh.userData = { type: 'vertex', index: i, color: vColor, fitting: vFitting };
            mesh.traverse((c: any) => { if (c.isMesh) c.userData.isStandardRender = true; });
            group.add(mesh);
        }

        // Wireframe dot marker
        const colorHex = (vFitting === 'joint' || vFitting === 'elbow') ? 0xff0000 : new THREE.Color(vColor).getHex();
        const ptGeo = new THREE.BufferGeometry().setFromPoints([points[i]!]);
        const ptMat = new THREE.PointsMaterial({ color: colorHex, size: Math.max(0.15, radius * 2.5), sizeAttenuation: true });
        const ptMesh = new THREE.Points(ptGeo, ptMat);
        ptMesh.userData = { type: 'vertex', index: i, color: vColor, fitting: vFitting, isWireframeVisual: true };
        ptMesh.visible = false;
        group.add(ptMesh);

        // ── Straight segment between this vertex and the next ──────────────
        if (i < points.length - 1) {
            const distance = points[i]!.distanceTo(points[i + 1]!);
            if (distance === 0) continue;

            let startOffset = 0;
            if (vFitting === 'elbow' || metaMap.vertex[i]?.elbowGap) startOffset = radius * 1.5;

            let nextFitting = metaMap.vertex[i + 1]?.fitting || 'joint';
            if (nextFitting === 'joint' && i + 1 < points.length - 1) {
                const nDirIn = new THREE.Vector3().subVectors(points[i + 1]!, points[i]!).normalize();
                const nDirOut = new THREE.Vector3().subVectors(points[i + 2]!, points[i + 1]!).normalize();
                if (nDirIn.dot(nDirOut) < 0.99) nextFitting = 'elbow';
            } else if (nextFitting === 'elbow90') {
                nextFitting = 'elbow';
            }

            if (nextFitting === 'elbow') {
                const bSize = radius * 1.5;
                const nd1 = points[i + 1]!.distanceTo(points[i]!);
                const nd2 = (i + 2 < points.length) ? points[i + 1]!.distanceTo(points[i + 2]!) : Infinity;
                if (nd1 < bSize || nd2 < bSize) nextFitting = 'joint';
            }

            let endOffset = 0;
            if (nextFitting === 'elbow' || metaMap.vertex[i + 1]?.elbowGap) endOffset = radius * 1.5;

            const activeDistance = Math.max(0.001, distance - startOffset - endOffset);
            if (activeDistance > 0.001) {
                const eColor = metaMap.edge[i]?.color || hexColor;
                const segment = new THREE.Mesh(edgeGeo, getPipeMaterial(eColor));
                segment.userData = { type: 'edge', startIndex: i, endIndex: i + 1, color: eColor, distance, startOffset, endOffset };
                segment.traverse((c: any) => { if (c.isMesh) c.userData.isStandardRender = true; });

                segment.scale.set(1, 1, activeDistance);
                const dir = new THREE.Vector3().subVectors(points[i + 1]!, points[i]!).normalize();
                const centerPos = points[i]!.clone().add(dir.clone().multiplyScalar(startOffset + activeDistance / 2));
                segment.position.copy(centerPos);
                segment.lookAt(points[i + 1]!);
                group.add(segment);

                // Thin solid cylinder for wireframe mode
                const wireRadius = Math.max(0.008, radius * 0.12);
                const wireGeo = new THREE.CylinderGeometry(wireRadius, wireRadius, activeDistance, 6, 1);
                const wireMat = new THREE.MeshBasicMaterial({ color: eColor });
                const wireMesh = new THREE.Mesh(wireGeo, wireMat);
                const wireMid = points[i]!.clone().add(dir.clone().multiplyScalar(startOffset + activeDistance / 2));
                wireMesh.position.copy(wireMid);
                wireMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
                wireMesh.userData = { type: 'edge', startIndex: i, endIndex: i + 1, color: eColor, distance, startOffset, endOffset, isWireframeVisual: true };
                wireMesh.visible = false;
                group.add(wireMesh);
            }
        }
    }

    return group;
}

export function disposePipeMesh(pipeObj: any) {
    if (!pipeObj) return;
    if (pipeObj.geometry) pipeObj.geometry.dispose();
    if (pipeObj.children) {
        pipeObj.children.forEach((child: any) => disposePipeMesh(child));
    }
}
