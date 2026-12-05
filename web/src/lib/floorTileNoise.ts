// Bob Jenkins' public-domain lookup3 finalizer. Cycles White Noise colours a
// board using hashes of (col,row,0), (col,row,0,1) and (col,row,0,2).
export const floorTileNoise = `
uint oakRot(uint n, uint by) { return (n << by) | (n >> (32u-by)); }
float oakHash(vec2 id, uint channel) {
  uint seed = 0xdeadbeefu + (channel == 0u ? 25u : 29u);
  uint a = seed + floatBitsToUint(id.x), b = seed + floatBitsToUint(id.y), c = seed;
  if (channel != 0u) {
    a = (a-c)^oakRot(c,4u); c += b;
    b = (b-a)^oakRot(a,6u); a += c;
    c = (c-b)^oakRot(b,8u); b += a;
    a = (a-c)^oakRot(c,16u); c += b;
    b = (b-a)^oakRot(a,19u); a += c;
    c = (c-b)^oakRot(b,4u); b += a;
    a += floatBitsToUint(float(channel));
  }
  c = (c^b)-oakRot(b,14u); a = (a^c)-oakRot(c,11u);
  b = (b^a)-oakRot(a,25u); c = (c^b)-oakRot(b,16u);
  a = (a^c)-oakRot(c,4u); b = (b^a)-oakRot(a,14u); c = (c^b)-oakRot(b,24u);
  return float(c)/4294967295.0;
}`;
