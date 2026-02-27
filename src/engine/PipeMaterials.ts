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

const _pipeMaterials: { [key: string]: THREE.MeshStandardMaterial } = {};

function createChevronTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;

    // Transparent background
    ctx.clearRect(0, 0, 64, 128);

    // Draw faint chevron pointing upward (along V axis)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const drawChevron = (y: number) => {
        ctx.beginPath();
        ctx.moveTo(12, y + 24);
        ctx.lineTo(32, y);
        ctx.lineTo(52, y + 24);
        ctx.stroke();
    };

    drawChevron(20);
    drawChevron(84);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    // Repeat more along length
    texture.repeat.set(1, 4);
    return texture;
}

const sharedChevronTexture = createChevronTexture();

export function getPipeMaterial(hexColor: string) {
    if (_pipeMaterials[hexColor]) return _pipeMaterials[hexColor];

    const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(hexColor),
        roughness: 0.3,
        metalness: 0.1,
        transparent: true,
        opacity: 1.0,
        side: THREE.DoubleSide,
        map: sharedChevronTexture,
    });

    _pipeMaterials[hexColor] = mat;
    return mat;
}

export function animateFlowIndicators() {
    if (sharedChevronTexture) {
        // Move the arrows down the pipe length continuously
        sharedChevronTexture.offset.y -= 0.005;
    }
}
