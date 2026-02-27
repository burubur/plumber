import * as THREE from 'three';
import { PlumberEngine } from './PlumberEngine';
import { createStraightPipeMesh, disposePipeMesh } from './PipeGenerator';

export function resolveTopology(
    allPipes: THREE.Group[],
    engine: PlumberEngine,
    mergeDist: number,
    transformControl: any
): THREE.Group[] {
    let currentPipes = [...allPipes];

    // ── Proximity merge (drift correction only) ─────────────────────────────
    // Only collapse vertices that are within MERGE_DIST of each other.
    const allVertices: { group: THREE.Group; index: number; pos: THREE.Vector3 }[] = [];
    currentPipes.forEach(group => {
        const pts = (group as any).sourcePoints as THREE.Vector3[];
        pts.forEach((pt, idx) => allVertices.push({ group, index: idx, pos: pt }));
    });
    // Union-find style: merge nearby vertices to a canonical position
    const canon = new Map<number, THREE.Vector3>(); // vertex array-index → canonical pos
    for (let i = 0; i < allVertices.length; i++) {
        if (canon.has(i)) continue;
        canon.set(i, allVertices[i]!.pos.clone());
        for (let j = i + 1; j < allVertices.length; j++) {
            if (canon.has(j)) continue;
            if (allVertices[i]!.pos.distanceTo(allVertices[j]!.pos) <= mergeDist) {
                // Snap j to i’s canonical position and write it back
                const canonPos = canon.get(i)!;
                allVertices[j]!.pos.copy(canonPos);
                const pts = (allVertices[j]!.group as any).sourcePoints as THREE.Vector3[];
                pts[allVertices[j]!.index]!.copy(canonPos);
                canon.set(j, canonPos);
            }
        }
    }

    // Build a spatial map: quantised position key → list of (group, vertexIndex) occupants
    const nodeMap = new Map<string, { group: THREE.Group, index: number }[]>();

    currentPipes.forEach(group => {
        const pts = (group as any).sourcePoints as THREE.Vector3[];
        pts.forEach((pt, idx) => {
            const key = `${Math.round(pt.x * 1000)},${Math.round(pt.y * 1000)},${Math.round(pt.z * 1000)}`;
            if (!nodeMap.has(key)) nodeMap.set(key, []);
            nodeMap.get(key)!.push({ group, index: idx });
        });
    });

    const groupsToRebuild = new Set<THREE.Group>();

    nodeMap.forEach((occupants) => {
        // Count how many pipe-branches arrive at this node
        let totalBranches = 0;
        occupants.forEach(occ => {
            const pts = (occ.group as any).sourcePoints as THREE.Vector3[];
            totalBranches += (occ.index === 0 || occ.index === pts.length - 1) ? 1 : 2;
        });

        // Helper: direction AWAY from the junction along an occupant's pipe
        const awayDir = (occ: { group: THREE.Group, index: number }): THREE.Vector3 => {
            const pts = (occ.group as any).sourcePoints as THREE.Vector3[];
            if (occ.index === 0 && pts.length > 1) {
                return new THREE.Vector3().subVectors(pts[1]!, pts[0]!).normalize();
            } else if (occ.index === pts.length - 1 && pts.length > 1) {
                return new THREE.Vector3().subVectors(pts[pts.length - 2]!, pts[pts.length - 1]!).normalize();
            }
            // Mid-vertex: average of both outgoing directions
            const d1 = new THREE.Vector3().subVectors(pts[occ.index - 1]!, pts[occ.index]!).normalize();
            const d2 = new THREE.Vector3().subVectors(pts[occ.index + 1]!, pts[occ.index]!).normalize();
            return d1.add(d2).normalize();
        };

        // Determine fitting type
        let autoFitting = 'joint';

        if (totalBranches <= 1) {
            autoFitting = 'joint'; // isolated terminal — just a plain open end
        } else if (totalBranches === 2) {
            // Two separate pipe ends meeting — straight or elbow?
            const endOccs = occupants.filter(occ => {
                const pts = (occ.group as any).sourcePoints as THREE.Vector3[];
                return occ.index === 0 || occ.index === pts.length - 1;
            });
            if (endOccs.length === 2) {
                const dir0 = awayDir(endOccs[0]!);
                const dir1 = awayDir(endOccs[1]!);
                if (dir0.dot(dir1) > -0.98) {
                    autoFitting = 'elbow';
                }
            }
        } else if (totalBranches === 3) {
            autoFitting = 'tee';
        } else {
            autoFitting = 'cross';
        }

        occupants.forEach((occ, i) => {
            const metaMap = (occ.group as any).metaMap;
            if (!metaMap) (occ.group as any).metaMap = { vertex: {}, edge: {} };
            if (!metaMap.vertex[occ.index]) metaMap.vertex[occ.index] = {};

            const currentFitting = metaMap.vertex[occ.index].fitting || 'joint';
            const isManualOverride = ['valve', 'union', 'reducer', 'faucetSocket'].includes(currentFitting);

            let assignedFitting = autoFitting;
            if ((autoFitting === 'tee' || autoFitting === 'cross') && i > 0) {
                assignedFitting = 'none';
            }

            if (autoFitting === 'elbow' && i === 0) {
                const endOccs = occupants.filter(o => {
                    const pts = (o.group as any).sourcePoints as THREE.Vector3[];
                    return o.index === 0 || o.index === pts.length - 1;
                });
                if (endOccs.length === 2) {
                    const thisDir = awayDir(endOccs[0]!);
                    const otherDir = awayDir(endOccs[1]!);
                    metaMap.vertex[occ.index].crossDirIn = thisDir.clone().negate();
                    metaMap.vertex[occ.index].crossDirOut = otherDir.clone();
                }
            } else if (autoFitting === 'elbow' && i > 0) {
                assignedFitting = 'none';
                metaMap.vertex[occ.index].elbowGap = true;
            }

            if ((autoFitting === 'tee' || autoFitting === 'cross') && i === 0) {
                metaMap.vertex[occ.index].teeDirs = occupants.map(o => awayDir(o));
            }

            if (!isManualOverride && currentFitting !== assignedFitting) {
                metaMap.vertex[occ.index].fitting = assignedFitting;
                groupsToRebuild.add(occ.group);
            } else if (!isManualOverride && autoFitting === 'elbow' && i === 0) {
                groupsToRebuild.add(occ.group);
            } else if (!isManualOverride && autoFitting === 'elbow' && i > 0) {
                groupsToRebuild.add(occ.group);
            } else if (!isManualOverride && (autoFitting === 'tee' || autoFitting === 'cross') && i === 0) {
                groupsToRebuild.add(occ.group);
            }
        });
    });

    groupsToRebuild.forEach(group => {
        const color = (group as any).materialColor;
        const radius = (group as any).pipeRadius;
        const metaMap = (group as any).metaMap;
        const newGroup = createStraightPipeMesh((group as any).sourcePoints, color, radius, metaMap);

        engine.scene.remove(group);
        disposePipeMesh(group);

        currentPipes = currentPipes.filter(p => p !== group);
        engine.scene.add(newGroup);
        currentPipes.push(newGroup);

        if (transformControl && transformControl.object === group) {
            transformControl.detach();
        }
    });

    return currentPipes;
}
