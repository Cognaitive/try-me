// Throwaway: dump GLB node tree + world-space bounding boxes per mesh node.
import { readFileSync } from "node:fs";

const buf = readFileSync(process.argv[2]);
const jsonLen = buf.readUInt32LE(12);
const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));

const I = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      for (let k = 0; k < 4; k++) o[c*4+r] += a[k*4+r] * b[c*4+k];
  return o;
}
function localMatrix(node) {
  if (node.matrix) return node.matrix;
  const [tx,ty,tz] = node.translation ?? [0,0,0];
  const [qx,qy,qz,qw] = node.rotation ?? [0,0,0,1];
  const [sx,sy,sz] = node.scale ?? [1,1,1];
  const x2=qx+qx, y2=qy+qy, z2=qz+qz;
  const xx=qx*x2, xy=qx*y2, xz=qx*z2, yy=qy*y2, yz=qy*z2, zz=qz*z2, wx=qw*x2, wy=qw*y2, wz=qw*z2;
  return [
    (1-(yy+zz))*sx, (xy+wz)*sx, (xz-wy)*sx, 0,
    (xy-wz)*sy, (1-(xx+zz))*sy, (yz+wx)*sy, 0,
    (xz+wy)*sz, (yz-wx)*sz, (1-(xx+yy))*sz, 0,
    tx, ty, tz, 1,
  ];
}
function xform(m, [x,y,z]) {
  return [
    m[0]*x + m[4]*y + m[8]*z + m[12],
    m[1]*x + m[5]*y + m[9]*z + m[13],
    m[2]*x + m[6]*y + m[10]*z + m[14],
  ];
}

const global = { min: [Infinity,Infinity,Infinity], max: [-Infinity,-Infinity,-Infinity] };
function visit(idx, parent, depth) {
  const node = gltf.nodes[idx];
  const world = mul(parent, localMatrix(node));
  let info = "";
  if (node.mesh !== undefined) {
    const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
    for (const prim of gltf.meshes[node.mesh].primitives) {
      const acc = gltf.accessors[prim.attributes.POSITION];
      // Transform all 8 corners of the accessor's local AABB.
      for (let i = 0; i < 8; i++) {
        const c = xform(world, [
          (i & 1 ? acc.max : acc.min)[0],
          (i & 2 ? acc.max : acc.min)[1],
          (i & 4 ? acc.max : acc.min)[2],
        ]);
        for (let a = 0; a < 3; a++) {
          min[a] = Math.min(min[a], c[a]); max[a] = Math.max(max[a], c[a]);
          global.min[a] = Math.min(global.min[a], c[a]); global.max[a] = Math.max(global.max[a], c[a]);
        }
      }
    }
    const f = (v) => v.map((n) => n.toFixed(3)).join(", ");
    info = ` mesh="${gltf.meshes[node.mesh].name ?? node.mesh}" bbox min[${f(min)}] max[${f(max)}]`;
  }
  console.log(`${"  ".repeat(depth)}${node.name ?? `#${idx}`}${info}`);
  (node.children ?? []).forEach((c) => visit(c, world, depth + 1));
}
gltf.scenes[gltf.scene ?? 0].nodes.forEach((n) => visit(n, I, 0));
const f = (v) => v.map((n) => n.toFixed(3)).join(", ");
console.log(`\nSCENE bbox min[${f(global.min)}] max[${f(global.max)}]`);
console.log(`SCENE size [${f(global.max.map((m, i) => m - global.min[i]))}]`);
