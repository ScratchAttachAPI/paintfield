import { bitmap, surface } from '../engine/textures'
import { random } from '../engine/math'
// Layer order is shared with world.wgsl.
const ground = ['litter', 'moss', 'dirt', 'mud']
const built = ['boards', 'trunk0', 'concrete', 'timber', 'trunk1', 'uniform3']
export async function materials(lowQuality = false) {
  const big = [...ground, ...built]
  const plants = [
    'fern_02.webp',
    'grass_medium_01.webp',
    'fir-twigs.avif',
    'nettle-a.avif',
    'grass-dry.avif',
  ]
  const props = ['shrub', 'rock', 'branch', 'debris']
  const scans = [
    'weed',
    'turf',
    'stump',
    'log',
    'roots',
    'tyre',
    'barrel',
    'drum',
    'limb',
    'twill',
    'leather',
    'webbing',
  ]
  const [sky, probes, bigA, bigB, cut, propA, propB, scanA, scanB] =
    await Promise.all([
      bitmap('sky-hdr.avif', lowQuality),
      lowQuality
        ? new ArrayBuffer(24)
        : fetch('/assets/probes.bin').then((r) => r.arrayBuffer()),
      Promise.all(big.map((n) => bitmap(n + '-a.avif', lowQuality))),
      Promise.all(big.map((n) => bitmap(n + '-b.avif', lowQuality))),
      Promise.all(plants.map((n) => bitmap(n, lowQuality))),
      Promise.all(props.map((n) => bitmap(n + '-a.avif', lowQuality))),
      Promise.all(props.map((n) => bitmap(n + '-b.avif', lowQuality))),
      Promise.all(scans.map((n) => bitmap(n + '-a.avif', lowQuality))),
      Promise.all(scans.map((n) => bitmap(n + '-b.avif', lowQuality))),
    ])
  const stencil = surface()
  stencil.font = '800 202px "Barlow Condensed"'
  stencil.textAlign = 'center'
  stencil.fillStyle = '#fff'
  for (let i = 0; i < 8; i++)
    stencil.fillText(
      '0' + (i + 1),
      (i % 4) * 256 + 128,
      Math.floor(i / 4) * 256 + 202,
    )
  const noise = surface(),
    rnd = random(318)
  for (let i = 0; i < 27000; i++) {
    const x = rnd() * 1024,
      y = rnd() * 1024,
      r = 0.5 + rnd() ** 5 * 5
    noise.fillStyle = 'rgba(255,255,255,' + rnd() + ')'
    noise.fillRect(x, y, r, r * 0.73)
  }
  const patches = surface()
  patches.textAlign = 'center'
  for (let i = 0; i < 10; i++) {
    const x = (i % 4) * 256 + 128,
      y = Math.floor(i / 4) * 256
    patches.fillStyle = i < 5 ? '#f5be16' : '#07afea'
    patches.font = '800 184px "Barlow Condensed"'
    patches.fillText(String(i + 1).padStart(2, '0'), x, y + 180)
    patches.font = '700 34px "Barlow Condensed"'
    patches.fillText('PAINTFIELD', x, y + 226, 210)
  }
  patches.globalCompositeOperation = 'destination-out'
  patches.drawImage(noise.canvas, 0, 0)
  const flat = surface()
  flat.fillStyle = 'rgb(128,128,160)'
  flat.fillRect(0, 0, 1024, 1024)
  const none = flat.canvas
  return {
    sky,
    probes,
    bigA,
    bigB,
    smallA: [...cut, ...propA, stencil.canvas, patches.canvas, ...scanA],
    smallB: [none, none, none, none, none, ...propB, none, none, ...scanB],
  }
}
