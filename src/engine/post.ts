import common from './common.wgsl?raw'
import source from './post.wgsl?raw'
const HDR: GPUTextureFormat = 'rgba16float'
const LEVELS = 6
type Resource = GPUBindingResource
type Pass = { pipe: GPURenderPipeline; bindings: number[] }
// Everything between the lit scene and the screen, in linear HDR.
export class Post {
  private passes: Record<string, Pass> = {}
  private groups: Record<string, GPUBindGroup> = {}
  private images: Record<string, GPUTexture> = {}
  private views: Record<string, GPUTextureView> = {}
  private linear: GPUSampler
  private wrap: GPUSampler
  private flip = 0
  private constructor(
    private device: GPUDevice,
    private uniform: GPUBuffer,
    private shared: Record<number, Resource>,
  ) {
    this.linear = device.createSampler({
      minFilter: 'linear',
      magFilter: 'linear',
    })
    this.wrap = device.createSampler({
      minFilter: 'linear',
      magFilter: 'linear',
      mipmapFilter: 'linear',
      addressModeU: 'repeat',
    })
  }
  static async create(
    device: GPUDevice,
    uniform: GPUBuffer,
    shared: Record<number, Resource>,
    format: GPUTextureFormat,
    lowQuality = false,
  ) {
    const post = new Post(device, uniform, shared)
    const module = device.createShaderModule({ code: common + source })
    const add: GPUBlendComponent = { srcFactor: 'one', dstFactor: 'one' }
    const mix: GPUBlendComponent = {
      srcFactor: 'src-alpha',
      dstFactor: 'one-minus-src-alpha',
    }
    const make = async (
      name: string,
      bindings: number[],
      targets: GPUColorTargetState[],
      vertex = 'quad',
      topology: GPUPrimitiveTopology = 'triangle-list',
    ) => {
      post.passes[name] = {
        bindings,
        pipe: await device.createRenderPipelineAsync({
          layout: 'auto',
          vertex: { module, entryPoint: vertex },
          fragment: {
            module,
            entryPoint: name === 'mote' ? 'moteFS' : name,
            targets,
          },
          primitive: { topology },
        }),
      }
    }
    const simple = [
      make('present', [0, 1, 6, 7, 9, 12, 13, 14], [{ format }]),
    ]
    const quality = lowQuality
      ? [make('fast', [1, 6], [{ format: HDR }])]
      : [
          make('half', [0, 2, 3, 4, 5, 6, 13, 14], [
            { format: 'rgba8unorm' },
            { format: HDR },
            { format: HDR },
          ]),
          make('compose', [0, 1, 2, 3, 6, 7, 8, 9, 10, 11, 15], [
            { format: HDR },
          ]),
          make(
            'mote',
            [0, 2, 4, 5],
            [{ format: HDR, blend: { color: add, alpha: add } }],
            'moteVS',
            'triangle-strip',
          ),
          make('resolve', [0, 1, 2, 6, 7, 12], [{ format: HDR }]),
          make('down', [1, 6], [{ format: HDR }]),
          make('up', [1, 6], [
            { format: HDR, blend: { color: mix, alpha: add } },
          ]),
          make('meter', [0, 1, 6, 7], [{ format: 'r16float' }]),
        ]
    await Promise.all([...simple, ...quality])
    return post
  }
  resize(
    w: number,
    h: number,
    depth: GPUTextureView,
    shadow: GPUTextureView,
  ) {
    for (const t of Object.values(this.images)) t.destroy()
    this.images = {}
    this.views = {}
    this.groups = {}
    const make = (
      name: string,
      format: GPUTextureFormat,
      width = w,
      height = h,
    ) => {
      this.images[name] = this.device.createTexture({
        size: [Math.max(1, width), Math.max(1, height)],
        format,
        usage:
          GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
      })
      this.views[name] = this.images[name].createView()
    }
    const hw = Math.ceil(w / 2),
      hh = Math.ceil(h / 2)
    make('color', HDR)
    make('ambient', HDR)
    make('surface', 'rgba8unorm')
    make('motion', 'rg16float')
    make('occlusion', 'rgba8unorm', hw, hh)
    make('fog', HDR, hw, hh)
    make('bounce', HDR, hw, hh)
    make('lit', HDR)
    make('history0', HDR)
    make('history1', HDR)
    for (let i = 0; i < LEVELS; i++)
      make('bloom' + i, HDR, w >> (i + 1), h >> (i + 1))
    make('light0', 'r16float', 1, 1)
    make('light1', 'r16float', 1, 1)
    this.views.depth = depth
    this.views.shadow = shadow
  }
  get targets() {
    return ['color', 'ambient', 'surface', 'motion'].map((k) => this.views[k])
  }
  private draw(
    enc: GPUCommandEncoder,
    name: string,
    targets: (string | GPUTextureView)[],
    inputs: Record<number, string>,
    load: GPULoadOp = 'clear',
    count = 3,
    instances = 1,
  ) {
    const { pipe, bindings } = this.passes[name]
    const key = name + Object.values(inputs)
    const fixed: Record<number, Resource> = {
      0: { buffer: this.uniform },
      1: this.linear,
      ...this.shared,
      11: this.wrap,
    }
    this.groups[key] ??= this.device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: bindings.map((binding) => ({
        binding,
        resource: fixed[binding] ?? this.views[inputs[binding]],
      })),
    })
    const pass = enc.beginRenderPass({
      colorAttachments: targets.map((t) => ({
        view: typeof t === 'string' ? this.views[t] : t,
        loadOp: load,
        storeOp: 'store',
      })),
    })
    pass.setPipeline(pipe)
    pass.setBindGroup(0, this.groups[key])
    pass.draw(count, instances)
    pass.end()
  }
  run(
    enc: GPUCommandEncoder,
    screen: GPUTextureView,
    motes: number,
    lowQuality = false,
  ) {
    if (lowQuality) {
      this.draw(enc, 'fast', ['lit'], { 6: 'color' })
      this.draw(enc, 'present', [screen], {
        6: 'lit',
        7: 'lit',
        9: 'light0',
        12: 'motion',
      })
      return
    }
    const now = 'history' + this.flip,
      old = 'history' + (1 - this.flip)
    this.flip = 1 - this.flip
    const scene = { 2: 'depth', 3: 'surface', 4: 'shadow' }
    this.draw(enc, 'half', ['occlusion', 'fog', 'bounce'], { ...scene, 6: 'color' })
    this.draw(enc, 'compose', ['lit'], {
      ...scene,
      6: 'color',
      7: 'ambient',
      8: 'fog',
      9: 'occlusion',
      15: 'bounce',
    })
    if (motes) this.draw(enc, 'mote', ['lit'], scene, 'load', 4, motes)
    this.draw(enc, 'resolve', [now], {
      2: 'depth',
      6: 'lit',
      7: old,
      12: 'motion',
    })
    for (let i = 0; i < LEVELS; i++)
      this.draw(enc, 'down', ['bloom' + i], {
        6: i ? 'bloom' + (i - 1) : now,
      })
    const light = 'light' + now.at(-1)
    this.draw(enc, 'meter', [light], {
      6: 'bloom' + (LEVELS - 1),
      7: 'light' + old.at(-1),
    })
    for (let i = LEVELS - 1; i > 0; i--)
      this.draw(enc, 'up', ['bloom' + (i - 1)], { 6: 'bloom' + i }, 'load')
    this.draw(enc, 'present', [screen], {
      6: now,
      7: 'bloom0',
      9: light,
      12: 'motion',
    })
  }
}
