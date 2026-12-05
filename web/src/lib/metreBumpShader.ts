// Three's default perturbNormalArb normalizes screen-space derivatives,
// discarding surface length. Keep that length for bump heights in metres.
export const metreBumpNormal = `
    vec3 warpDx = dFdx(-vViewPosition), warpDy = dFdy(-vViewPosition);
    vec3 warpTx = cross(warpDy, normal), warpTy = cross(normal, warpDx);
    float warpArea = dot(warpDx, warpTx) * faceDirection;
    vec2 relief = dHdxy_fwd();
    if (abs(warpArea) > 1e-16) {
      normal = normalize(abs(warpArea)*normal - sign(warpArea)*(relief.x*warpTx + relief.y*warpTy));
    }
`;
