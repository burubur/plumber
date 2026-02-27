import * as THREE from 'three';

import { PipeMetaMap, getPipeMaterial, animateFlowIndicators } from './PipeMaterials';
export { animateFlowIndicators };
export type { PipeMetaMap };
import { buildJunction, buildElbow } from './PipeFittings';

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

        // Always calculate physical geometric directions first
        if (i > 0 && i < points.length - 1) {
            dirIn.subVectors(points[i]!, points[i - 1]!).normalize();
            dirOut.subVectors(points[i + 1]!, points[i]!).normalize();
        } else if (crossDirIn && crossDirOut) {
            dirIn.copy(crossDirIn);
            dirOut.copy(crossDirOut);
        } else if (i === 0 && points.length > 1) {
            dirOut.subVectors(points[1]!, points[0]!).normalize();
            dirIn.copy(dirOut).negate(); // mirror
        } else if (points.length > 1) {
            dirIn.subVectors(points[i]!, points[i - 1]!).normalize();
            dirOut.copy(dirIn).negate(); // mirror
        } else {
            dirIn.set(1, 0, 0);
            dirOut.set(0, 1, 0);
        }

        if (vFitting === 'joint' && i > 0 && i < points.length - 1) {
            if (dirIn.dot(dirOut) < 0.99) vFitting = 'elbow';
        } else if (vFitting === 'elbow90' || vFitting === 'elbow') {
            vFitting = 'elbow';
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
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.4, radius * 0.4, radius * 1.5, 8), mat);
            stem.position.y = radius * 0.75;

            const wheelMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
            const wheel = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.8, radius * 0.3, 8, 16), wheelMat);
            wheel.position.y = radius * 1.5;
            wheel.rotation.x = Math.PI / 2;

            (mesh as THREE.Group).add(body);
            (mesh as THREE.Group).add(stem);
            (mesh as THREE.Group).add(wheel);

            const alignDir = (i < points.length - 1) ? dirOut : dirIn;
            (mesh as THREE.Group).lookAt(points[i]!.clone().add(alignDir));

        } else if (vFitting === 'union') {
            mesh = new THREE.Group();

            const unionLen = radius * 2.5;
            const unionGeo = new THREE.CylinderGeometry(radius * 1.3, radius * 1.3, unionLen, 16);
            const unionMesh = new THREE.Mesh(unionGeo, mat);
            unionMesh.rotateX(Math.PI / 2); // Align cylinder with Z axis (lookAt uses -Z)

            const ridgeGeo = new THREE.TorusGeometry(radius * 1.35, radius * 0.15, 8, 16);
            const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6, metalness: 0.5 });

            const ridge1 = new THREE.Mesh(ridgeGeo, ridgeMat);
            ridge1.position.z = unionLen * 0.3;
            const ridge2 = new THREE.Mesh(ridgeGeo, ridgeMat);
            ridge2.position.z = -unionLen * 0.3;
            const ridge3 = new THREE.Mesh(ridgeGeo, ridgeMat); // Middle ridge

            (mesh as THREE.Group).add(unionMesh);
            (mesh as THREE.Group).add(ridge1);
            (mesh as THREE.Group).add(ridge2);
            (mesh as THREE.Group).add(ridge3);

            const alignDir = (i < points.length - 1) ? dirOut : dirIn;
            (mesh as THREE.Group).lookAt(points[i]!.clone().add(alignDir));

        } else if (vFitting === 'reducer') {
            // A cone pointing from the larger side to the smaller side
            jointGeo = new THREE.ConeGeometry(radius * 1.5, radius * 3, 16);
            mesh = new THREE.Mesh(jointGeo, mat);

            // ConeGeometry points exactly UP (+Y). 
            // We want it oriented along the pipe. Use setFromUnitVectors.
            const alignDir = (i < points.length - 1) ? dirOut.clone() : dirIn.clone();
            (mesh as THREE.Mesh).quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), alignDir);

        } else if (vFitting === 'faucetSocket') {
            mesh = new THREE.Group();
            const pvcCollar = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.5, radius * 1.5, radius * 1.2, 16), mat);
            pvcCollar.rotateX(Math.PI / 2); // Map cylinder Y-up to Z-up for lookAt

            const threadMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.7, metalness: 0.8 });
            const threadBase = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.9, radius * 0.9, radius * 1.8, 16), threadMat);
            threadBase.rotateX(Math.PI / 2);
            threadBase.position.z = -radius * 1.5; // Threads out away from Z+ pipe

            for (let r = 0; r < 4; r++) {
                const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.92, radius * 0.05, 8, 16), threadMat);
                ring.position.z = -radius * 0.9 - (r * radius * 0.3); // Stack threads outward
                (mesh as THREE.Group).add(ring);
            }

            (mesh as THREE.Group).add(pvcCollar);
            (mesh as THREE.Group).add(threadBase);

            // Validate orient logic: lookAt directs the local -Z axis towards the target point.
            // If threads are on negative Z, we want -Z to point AWAY from the pipe.
            if (i > 0 && i === points.length - 1) {
                (mesh as THREE.Group).lookAt(points[i]!.clone().add(dirIn));
            } else if (i === 0 && points.length > 1) {
                (mesh as THREE.Group).lookAt(points[i]!.clone().sub(dirOut));
            } else {
                (mesh as THREE.Group).lookAt(points[i]!.clone().add(dirOut));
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
