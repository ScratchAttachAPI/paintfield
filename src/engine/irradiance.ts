// Project a lat-long panorama onto the first three bands of real spherical
// harmonics. Bake the Lambert cosine convolution and the 1/pi BRDF together.
export function projectSky(pixels: Uint8ClampedArray, w: number, h: number) {
  const sh = new Float32Array(36)
  let area = 0
  for (let j = 0; j < h; j++) {
    const latitude = (0.5 - (j + 0.5) / h) * Math.PI
    const y = Math.sin(latitude),
      weight = Math.cos(latitude)
    for (let i = 0; i < w; i++) {
      const a = ((i + 0.5) / w - 0.68) * 2 * Math.PI
      const x = weight * Math.sin(a),
        z = -weight * Math.cos(a)
      const basis = [
        1,
        2 * x,
        2 * y,
        2 * z,
        3.75 * x * y,
        3.75 * y * z,
        0.3125 * (3 * z * z - 1),
        3.75 * x * z,
        0.9375 * (x * x - y * y),
      ]
      const start = 4 * (j * w + i)
      for (let c = 0; c < 3; c++) {
        const linear = (pixels[start + c] / 255) ** 2.2 * weight
        for (let k = 0; k < 9; k++) sh[k * 4 + c] += linear * basis[k]
      }
      area += weight
    }
  }
  return sh.map((v) => v / area)
}
