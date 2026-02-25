import * as THREE from 'three';

export interface PipeMetaMap {
    vertex: { [index: number]: { color?: string, fitting?: string, crossDirIn?: THREE.Vector3, crossDirOut?: THREE.Vector3, elbowGap?: boolean } };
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

/**
 * Replaces CatmullRom curving with perfectly straight right-angle cylinder intersections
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

    // PRD: Pipe rendered explicitly hollow with actual wall thickness
    const shape = new THREE.Shape();
    shape.absarc(0, 0, radius, 0, Math.PI * 2, false);
    const holePath = new THREE.Path();
    const wallThickness = Math.max(0.02, radius * 0.15); // Standardized proportional wall thickness (15%)
    holePath.absarc(0, 0, radius - wallThickness, 0, Math.PI * 2, true);
    shape.holes.push(holePath);

    // Extrude along Z-axis (default) with depth=1
    const edgeGeo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 16 });
    edgeGeo.translate(0, 0, -0.5); // Center exactly like the previous Cylinder rotated along Z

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
            // Any deviation from a straight line triggers an elbow
            if (dirIn.dot(dirOut) < 0.99) vFitting = 'elbow';
        } else if (vFitting === 'elbow90' || vFitting === 'elbow') {
            vFitting = 'elbow';
            if (i > 0 && i < points.length - 1) {
                // Mid-point elbow within the same pipe
                dirIn.subVectors(points[i]!, points[i - 1]!).normalize();
                dirOut.subVectors(points[i + 1]!, points[i]!).normalize();
            } else if (crossDirIn && crossDirOut) {
                // Cross-pipe junction — directions stored by autoConnectPipes
                dirIn.copy(crossDirIn);
                dirOut.copy(crossDirOut);
            } else if (i === 0 && points.length > 1) {
                // End vertex with no cross info: use this pipe's own outgoing direction
                dirOut.subVectors(points[1]!, points[0]!).normalize();
                dirIn.copy(dirOut).negate();
            } else if (points.length > 1) {
                // Start vertex with no cross info: use this pipe's own incoming direction
                dirIn.subVectors(points[i]!, points[i - 1]!).normalize();
                dirOut.copy(dirIn).negate();
            } else {
                dirIn.set(1, 0, 0);
                dirOut.set(0, 1, 0);
            }
        }

        if (vFitting === 'elbow') {
            const bSize = radius * 1.5;
            const d1 = i > 0 ? points[i]!.distanceTo(points[i - 1]!) : Infinity;
            const d2 = i < points.length - 1 ? points[i]!.distanceTo(points[i + 1]!) : Infinity;
            if (d1 < bSize || d2 < bSize) {
                vFitting = 'joint';
            }
        }

        const mat = getPipeMaterial(vColor);

        let jointGeo;
        let mesh;

        if (vFitting === 'valve') {
            mesh = new THREE.Group();
            const body = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.5, 16, 16), mat);
            const wheelMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
            const wheel = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.8, radius * 0.3, 8, 16), wheelMat);
            wheel.position.y = radius * 1.5;
            wheel.rotation.x = Math.PI / 2;
            mesh.add(body);
            mesh.add(wheel);
        } else if (vFitting === 'reducer') {
            jointGeo = new THREE.ConeGeometry(radius * 1.5, radius * 3, 16);
            mesh = new THREE.Mesh(jointGeo, mat);
            if (i < points.length - 1 && points[i + 1]!) {
                mesh.lookAt(points[i + 1]!);
            } else if (i > 0 && points[i - 1]!) {
                // lookAt uses world coordinates implicitly if added to scene, but here we just point
                // Assuming points[i-1] is local space or we do pure rotation after
                mesh.lookAt(points[i - 1]!);
                mesh.rotateX(Math.PI);
            }
        } else if (vFitting === 'faucetSocket') {
            mesh = new THREE.Group();
            // PVC collar base
            const pvcCollar = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.5, radius * 1.5, radius * 1.2, 16), mat);
            pvcCollar.rotateX(Math.PI / 2);

            // Metallic threaded tip
            const threadMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7, metalness: 0.8 });
            const threadBase = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.9, radius * 0.9, radius * 1.8, 16), threadMat);
            threadBase.rotateX(Math.PI / 2);
            threadBase.position.z = radius * 1.5; // push it outwards

            // Add subtle thread rings
            for (let r = 0; r < 4; r++) {
                const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.92, radius * 0.05, 8, 16), threadMat);
                ring.position.z = radius * 0.9 + (r * radius * 0.3);
                mesh.add(ring);
            }

            mesh.add(pvcCollar);
            mesh.add(threadBase);

            // Orient directly OUTWARD from the pipe end
            if (i > 0 && points[i - 1]!) {
                mesh.lookAt(points[i]!.clone().add(dirIn));
            } else if (i < points.length - 1 && points[i + 1]!) {
                mesh.lookAt(points[i]!.clone().sub(dirOut));
            }
        } else if (vFitting === 'elbow') {
            mesh = new THREE.Group();
            const bendSize = radius * 1.5;

            const p0 = dirIn.clone().multiplyScalar(-bendSize);
            const p1 = new THREE.Vector3(0, 0, 0);
            const p2 = dirOut.clone().multiplyScalar(bendSize);

            const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);

            const elbowShape = new THREE.Shape();
            elbowShape.absarc(0, 0, radius * 1.15, 0, Math.PI * 2, false);
            const elbowHole = new THREE.Path();
            elbowHole.absarc(0, 0, radius, 0, Math.PI * 2, true); // Wall thickness = radius * 0.15
            elbowShape.holes.push(elbowHole);

            const tubeGeo = new THREE.ExtrudeGeometry(elbowShape, { extrudePath: curve as any, bevelEnabled: false, curveSegments: 16, steps: 16 });
            mesh.add(new THREE.Mesh(tubeGeo, mat));

            const collarGeo = new THREE.CylinderGeometry(radius * 1.35, radius * 1.35, radius * 0.8, 16);
            collarGeo.rotateX(Math.PI / 2);

            const collar1 = new THREE.Mesh(collarGeo, mat);
            collar1.position.copy(p0);
            collar1.lookAt(collar1.position.clone().sub(dirIn));
            mesh.add(collar1);

            const collar2 = new THREE.Mesh(collarGeo, mat);
            collar2.position.copy(p2);
            collar2.lookAt(collar2.position.clone().add(dirOut));
            mesh.add(collar2);
        } else if (vFitting === 'tee') {
            mesh = new THREE.Group();

            const teeShape = new THREE.Shape();
            teeShape.absarc(0, 0, radius * 1.2, 0, Math.PI * 2, false);
            const teeHole = new THREE.Path();
            teeHole.absarc(0, 0, radius * 1.05, 0, Math.PI * 2, true); // Wall thickness = radius * 0.15
            teeShape.holes.push(teeHole);

            const cyl = new THREE.ExtrudeGeometry(teeShape, { depth: radius * 3, bevelEnabled: false, curveSegments: 16 });
            cyl.translate(0, 0, -radius * 1.5);

            const m1 = new THREE.Mesh(cyl, mat);
            m1.rotation.x = Math.PI / 2; // Extrude is on Z, rotate to Y
            const m2 = new THREE.Mesh(cyl, mat); // M2 stays on Z
            m2.rotation.y = Math.PI / 2; // Rotate around Y so it crosses the 1st

            mesh.add(m1);
            mesh.add(m2);
        } else if (vFitting === 'cross') {
            mesh = new THREE.Group();

            const crossShape = new THREE.Shape();
            crossShape.absarc(0, 0, radius * 1.2, 0, Math.PI * 2, false);
            const crossHole = new THREE.Path();
            crossHole.absarc(0, 0, radius * 1.05, 0, Math.PI * 2, true); // Wall thickness = radius * 0.15
            crossShape.holes.push(crossHole);

            const cyl = new THREE.ExtrudeGeometry(crossShape, { depth: radius * 3, bevelEnabled: false, curveSegments: 16 });
            cyl.translate(0, 0, -radius * 1.5);

            const m1 = new THREE.Mesh(cyl, mat);
            m1.rotation.x = Math.PI / 2; // Rotate Extrude (Z) to Y-Axis
            const m2 = new THREE.Mesh(cyl, mat);
            m2.rotation.y = Math.PI / 2; // Rotate Extrude (Z) to X-Axis
            const m3 = new THREE.Mesh(cyl, mat);
            // No rotation needed for M3, it natively extrudes along Z-Axis

            mesh.add(m1);
            mesh.add(m2);
            mesh.add(m3);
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

        // Add explicit Point for wireframe dot rendering (red = auto-joint/elbow, colored = manual fitting)
        const colorHex = (vFitting === 'joint' || vFitting === 'elbow') ? 0xff0000 : new THREE.Color(vColor).getHex();
        const ptGeo = new THREE.BufferGeometry().setFromPoints([points[i]!]);
        const ptMat = new THREE.PointsMaterial({ color: colorHex, size: Math.max(0.15, radius * 2.5), sizeAttenuation: true });
        const ptMesh = new THREE.Points(ptGeo, ptMat);
        ptMesh.userData = { type: 'vertex', index: i, color: vColor, fitting: vFitting, isWireframeVisual: true };
        ptMesh.visible = false;
        group.add(ptMesh);

        if (i < points.length - 1) {
            const distance = points[i]!.distanceTo(points[i + 1]!);
            if (distance === 0) continue;

            let startOffset = 0;
            // Apply gap when this vertex is an elbow (rendered here) OR when it is the
            // silent endpoint of a cross-pipe elbow rendered on the other pipe group.
            if (vFitting === 'elbow' || metaMap.vertex[i]?.elbowGap) startOffset = radius * 1.5;

            let nextFitting = metaMap.vertex[i + 1]?.fitting || 'joint';
            if (nextFitting === 'joint' && i + 1 > 0 && i + 1 < points.length - 1) {
                const nDirIn = new THREE.Vector3().subVectors(points[i + 1]!, points[i]!).normalize();
                const nDirOut = new THREE.Vector3().subVectors(points[i + 2]!, points[i + 1]!).normalize();
                if (nDirIn.dot(nDirOut) < 0.99) {
                    nextFitting = 'elbow';
                }
            } else if (nextFitting === 'elbow90') {
                nextFitting = 'elbow';
            }

            if (nextFitting === 'elbow') {
                const bSize = radius * 1.5;
                const nd1 = points[i + 1]!.distanceTo(points[i]!);
                const nd2 = (i + 2 < points.length) ? points[i + 1]!.distanceTo(points[i + 2]!) : Infinity;
                if (nd1 < bSize || nd2 < bSize) {
                    nextFitting = 'joint';
                }
            }

            let endOffset = 0;
            // Apply gap when the next vertex is an elbow (rendered there) OR when it is the
            // silent endpoint of a cross-pipe elbow rendered on the other pipe group.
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

                // Add thin cylinder mesh as wireframe segment representation.
                // THREE.Line is capped at 1px on all WebGL platforms; a cylinder gives real thickness.
                const wireRadius = Math.max(0.008, radius * 0.12); // ~12% of pipe radius — slender but visible
                const wireGeo = new THREE.CylinderGeometry(wireRadius, wireRadius, activeDistance, 6, 1);
                const wireMat = new THREE.MeshBasicMaterial({ color: eColor });
                const wireMesh = new THREE.Mesh(wireGeo, wireMat);
                // CylinderGeometry is Y-axis aligned by default; align it between the two points
                const wireMid = points[i]!.clone().add(dir.clone().multiplyScalar(startOffset + activeDistance / 2));
                wireMesh.position.copy(wireMid);
                wireMesh.quaternion.setFromUnitVectors(
                    new THREE.Vector3(0, 1, 0), // cylinder default axis
                    dir.clone().normalize(),
                );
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
        pipeObj.children.forEach((child: any) => {
            disposePipeMesh(child);
        });
    }
}
