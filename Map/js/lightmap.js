// Light on the ground and the walls at night. The exporter bakes where every lamp, torch and fire shines into two
// pictures of the whole map (lightmap0.png: the ground floor, lightmap1.png: the floors above), with walls
// stopping the light. Every material of the map adds its picture on top of its own colour as the sky gets dark.
import * as THREE from '../vendor/three/three.module.min.js';

/** Which picture a part of the map uses: the ground floor's, the upper floors', or none (roofs). */
export function lightBand(kind, level) {
    if (kind === 'roof') return null;
    return level > 0 ? 1 : 0;
}

/** Where a spot of the viewer's world is in the pictures, 0 to 1 each way; v grows to the north. */
export function lightUv(x, z, width, depth) {
    return [x / width, -z / depth];
}

const ALWAYS = { value: 1 };
const VERTEX_HEAD = 'varying vec3 vLightPos;\n';
const VERTEX_BODY = `
    vec4 lightWorld = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
        lightWorld = instanceMatrix * lightWorld;
    #endif
    vLightPos = (modelMatrix * lightWorld).xyz;
`;
const FRAGMENT_HEAD = `
    varying vec3 vLightPos;
    uniform sampler2D lightPicture;
    uniform vec2 lightSize;
    uniform float lightNight;
    uniform float lightOwn;
`;
// A wall stands on the line between two tiles. Looking half a tile towards the side the face is seen from picks
// the tile on the viewer's side of it: the inside of a lit room glows, its outside wall does not.
const FRAGMENT_BODY = `
    if (lightNight > 0.01) {
        vec3 face = normalize(cross(dFdx(vLightPos), dFdy(vLightPos)));
        if (dot(face, cameraPosition - vLightPos) < 0.0) face = -face;
        vec2 spot = vLightPos.xz + face.xz * 0.5;
        vec3 lamp = texture2D(lightPicture, vec2(spot.x / lightSize.x, -spot.y / lightSize.y)).rgb
            * lightNight * lightOwn;
        // lit by a lamp, a surface shows its own colour again instead of the night's blue
        diffuseColor.rgb += diffuseColor.rgb / max(diffuse, vec3(0.05)) * lamp * 1.15;
    }
`;

/**
 * @param ctx the scene; reads ctx.night (0 by day, 1 in deep night) and ctx.size
 * @returns {{ apply(material, band): void, update(): void, setShown(on): void }}
 */
export function createLightMap(ctx, base, version) {
    const dark = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    dark.needsUpdate = true;
    const night = { value: 0 };
    const size = { value: new THREE.Vector2(ctx.size.width, ctx.size.depth) };
    const pictures = [{ value: dark }, { value: dark }];
    const loader = new THREE.TextureLoader();
    pictures.forEach((picture, band) => {
        loader.load(`${base}lightmap${band}.png?v=${version}`, (texture) => {
            texture.colorSpace = THREE.NoColorSpace;
            texture.generateMipmaps = false;
            texture.minFilter = texture.magFilter = THREE.LinearFilter;
            picture.value = texture;
        }, undefined, () => {});       // without the picture, nights are simply dark
    });
    let shown = true;
    let lastCheck = -Infinity;

    return {
        /**
         * Makes a material add the light of its band. Call once per material, before it is first drawn.
         * @param own optional { value }: this material's own strength, 0 to switch its lamp light off
         */
        apply(material, band, own = ALWAYS) {
            if (band === null || band === undefined || material.userData.lightBand !== undefined) return;
            material.userData.lightBand = band;
            material.onBeforeCompile = (shader) => {
                shader.uniforms.lightPicture = pictures[band];
                shader.uniforms.lightSize = size;
                shader.uniforms.lightNight = night;
                shader.uniforms.lightOwn = own;
                shader.vertexShader = VERTEX_HEAD + shader.vertexShader
                    .replace('#include <project_vertex>', `#include <project_vertex>\n${VERTEX_BODY}`);
                shader.fragmentShader = shader.fragmentShader
                    .replace('#include <common>', `#include <common>\n${FRAGMENT_HEAD}`)
                    .replace('#include <color_fragment>', `#include <color_fragment>\n${FRAGMENT_BODY}`);
            };
            material.customProgramCacheKey = () => `light${band}`;
            material.needsUpdate = true;
        },
        update(nowMs) {
            night.value = shown ? (ctx.night ?? 0) : 0;
            if (nowMs - lastCheck < 250 || !ctx.farBySquare) return;
            lastCheck = nowMs;
            // a far-away picture is lit only where the square's buildings stand on it: lamp light on a flat
            // picture with no lamp in sight looks wrong
            for (const [key, far] of ctx.farBySquare) {
                if (far.userData.lampLight) far.userData.lampLight.value = ctx.midBySquare?.has(key) ? 1 : 0;
            }
        },
        setShown(on) { shown = on; },
    };
}
