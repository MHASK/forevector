/// <reference types="@webgpu/types" />
import type { ImageUpload } from '#gpu-renderer/atlas/images'
import type { IslandUpload } from '#gpu-renderer/atlas/islands'
import type { MaskUpload } from '#gpu-renderer/atlas/masks'
import type { BackendPlan, GpuBackend, Pass, PassItem, TableName } from '#gpu-renderer/gpu/backend'
import { BLIT_WGSL, UBER_WGSL } from '#gpu-renderer/gpu/wgsl'
import { IMAGE_PAGE, INSTANCE_BYTES, ISLAND_PAGE, MASK_PAGE, TILE } from '#gpu-renderer/layout'

// WebGPU: one instance pool, tables as storage buffers, atlases and the tile cache as texture
// arrays, timestamp queries for GPU time when the adapter has them.

const QUAD_BYTES = 48
const MAX_QUADS = 4096
const QUERIES = 64

interface Table {
  buffer: GPUBuffer
  size: number
}

interface Readback {
  buffer: GPUBuffer
  busy: boolean
}

export class WebGPUBackend implements GpuBackend {
  readonly name = 'webgpu'
  readonly bytes: Record<string, number> = {}
  compileMs = 0
  cacheSlots = 0
  private gone = false
  private width = 1
  private height = 1
  private readonly tables = new Map<TableName, Table>()
  private bindGroups: Record<string, GPUBindGroup> | null = null
  private gpuTimes: number[] = []
  private readonly readbacks: Readback[] = []

  private constructor(
    private readonly device: GPUDevice,
    private readonly context: GPUCanvasContext,
    private readonly format: GPUTextureFormat,
    private readonly timestamps: boolean,
    private readonly pipelines: Record<
      'uberScreen' | 'uberCache' | 'blitScreen',
      GPURenderPipeline
    >,
    private readonly resources: {
      uniforms: GPUBuffer
      pool: GPUBuffer
      maskTex: GPUTexture
      thumbTex: GPUTexture
      fullTex: GPUTexture
      islandTex: GPUTexture
      cacheTex: GPUTexture
      cacheViews: GPUTextureView[]
      quads: GPUBuffer
      linear: GPUSampler
      nearest: GPUSampler
      querySet: GPUQuerySet | null
      resolve: GPUBuffer | null
    }
  ) {
    device.lost
      .then(() => {
        this.gone = true
        return undefined
      })
      .catch(() => undefined)
  }

  static async create(canvas: HTMLCanvasElement, plan: BackendPlan): Promise<WebGPUBackend | null> {
    if (!('gpu' in navigator)) return null
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) return null
    const timestamps = adapter.features.has('timestamp-query')
    const poolBytes = Math.min(plan.poolBytes, adapter.limits.maxStorageBufferBindingSize)
    const device = await adapter.requestDevice({
      requiredFeatures: timestamps ? ['timestamp-query'] : [],
      requiredLimits: {
        maxStorageBufferBindingSize: poolBytes,
        maxBufferSize: Math.min(adapter.limits.maxBufferSize, Math.max(poolBytes, 256 << 20)),
        maxTextureArrayLayers: adapter.limits.maxTextureArrayLayers
      }
    })
    const context = canvas.getContext('webgpu')
    if (!context) {
      device.destroy()
      return null
    }
    const format = navigator.gpu.getPreferredCanvasFormat()
    context.configure({ device, format, alphaMode: 'opaque' })
    const t0 = performance.now()
    const uber = device.createShaderModule({ code: UBER_WGSL })
    const blit = device.createShaderModule({ code: BLIT_WGSL })
    const blend: GPUBlendState = {
      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }
    }
    const pipeline = (module: GPUShaderModule, target: GPUTextureFormat) =>
      device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module, entryPoint: 'vs' },
        fragment: { module, entryPoint: 'fs', targets: [{ format: target, blend }] },
        primitive: { topology: 'triangle-list' }
      })
    const [uberScreen, uberCache, blitScreen] = await Promise.all([
      pipeline(uber, format),
      pipeline(uber, 'rgba8unorm'),
      pipeline(blit, format)
    ])
    const compileMs = performance.now() - t0
    const layers = Math.max(1, Math.min(plan.cacheSlots, adapter.limits.maxTextureArrayLayers))
    const array = (size: number, pages: number, format: GPUTextureFormat, usage: number) =>
      device.createTexture({ size: [size, size, Math.max(1, pages)], format, usage })
    const sampled = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    const cacheTex = array(
      TILE,
      layers,
      'rgba8unorm',
      GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT
    )
    const backend = new WebGPUBackend(
      device,
      context,
      format,
      timestamps,
      { uberScreen, uberCache, blitScreen },
      {
        uniforms: device.createBuffer({
          size: 256,
          usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        }),
        pool: device.createBuffer({
          size: poolBytes,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
        }),
        maskTex: array(MASK_PAGE, plan.maskPages, 'r8unorm', sampled),
        thumbTex: array(
          IMAGE_PAGE,
          plan.thumbPages,
          'rgba8unorm',
          sampled | GPUTextureUsage.RENDER_ATTACHMENT
        ),
        fullTex: array(
          IMAGE_PAGE,
          plan.fullPages,
          'rgba8unorm',
          sampled | GPUTextureUsage.RENDER_ATTACHMENT
        ),
        islandTex: array(ISLAND_PAGE, plan.islandPages, 'rgba8unorm', sampled),
        cacheTex,
        cacheViews: Array.from({ length: layers }, (_, i) =>
          cacheTex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 })
        ),
        quads: device.createBuffer({
          size: QUAD_BYTES * MAX_QUADS,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
        }),
        linear: device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
        nearest: device.createSampler({ magFilter: 'nearest', minFilter: 'nearest' }),
        querySet: timestamps ? device.createQuerySet({ type: 'timestamp', count: QUERIES }) : null,
        resolve: timestamps
          ? device.createBuffer({
              size: QUERIES * 8,
              usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC
            })
          : null
      }
    )
    backend.compileMs = compileMs
    backend.cacheSlots = layers
    const b = backend.bytes
    b.uniforms = 256
    b.pool = poolBytes
    b.masks = MASK_PAGE * MASK_PAGE * plan.maskPages
    b.images = IMAGE_PAGE * IMAGE_PAGE * 4 * (plan.thumbPages + plan.fullPages)
    b.islands = ISLAND_PAGE * ISLAND_PAGE * 4 * plan.islandPages
    b.cache = TILE * TILE * 4 * layers
    b.quads = QUAD_BYTES * MAX_QUADS
    for (const name of ['groups', 'clips', 'masks', 'images', 'islands'] as const)
      backend.setTable(name, new Float32Array(16))
    backend.resize(canvas.width, canvas.height)
    return backend
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    // The swap chain: three buffers of the canvas's size, as the compositor holds them.
    this.bytes.swapchain = this.width * this.height * 4 * 3
  }

  lost(): boolean {
    return this.gone
  }

  setTable(name: TableName, data: Float32Array): void {
    const size = Math.max(256, data.byteLength)
    let table = this.tables.get(name)
    if (!table || table.size < size) {
      table?.buffer.destroy()
      const cap = Math.max(size, table ? table.size * 2 : 0)
      table = {
        buffer: this.device.createBuffer({
          size: cap,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
        }),
        size: cap
      }
      this.tables.set(name, table)
      this.bytes[`table_${name}`] = cap
      this.bindGroups = null
    }
    this.device.queue.writeBuffer(table.buffer, 0, data)
  }

  writeTable(name: TableName, data: Float32Array, from: number, to: number): void {
    const table = this.tables.get(name)
    if (!table || to * 4 > table.size) {
      this.setTable(name, data)
      return
    }
    if (to > from) this.device.queue.writeBuffer(table.buffer, from * 4, data, from, to - from)
  }

  writePool(first: number, data: Float32Array): void {
    this.device.queue.writeBuffer(this.resources.pool, first * INSTANCE_BYTES, data)
  }

  uploadMask(u: MaskUpload): void {
    this.device.queue.writeTexture(
      { texture: this.resources.maskTex, origin: [u.x, u.y, u.page] },
      u.data,
      { bytesPerRow: u.w, rowsPerImage: u.h },
      [u.w, u.h, 1]
    )
  }

  uploadImage(u: ImageUpload): void {
    const texture = u.tier === 'thumb' ? this.resources.thumbTex : this.resources.fullTex
    this.device.queue.copyExternalImageToTexture(
      { source: u.source },
      { texture, origin: [u.x, u.y, u.page], premultipliedAlpha: true },
      [u.w, u.h]
    )
  }

  uploadIsland(u: IslandUpload): void {
    this.device.queue.writeTexture(
      { texture: this.resources.islandTex, origin: [u.x, u.y, u.page] },
      u.data,
      { bytesPerRow: u.w * 4, rowsPerImage: u.h },
      [u.w, u.h, 1]
    )
  }

  private table(name: TableName): GPUBuffer {
    const table = this.tables.get(name)
    if (!table) throw new Error(`No ${name} table`)
    return table.buffer
  }

  private ensureBindGroups(): Record<string, GPUBindGroup> {
    if (this.bindGroups) return this.bindGroups
    const d = this.device
    const r = this.resources
    const uber = (pipeline: GPURenderPipeline) =>
      d.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: r.uniforms, size: 32 } },
          { binding: 1, resource: { buffer: r.pool } },
          { binding: 2, resource: { buffer: this.table('groups') } },
          { binding: 3, resource: { buffer: this.table('clips') } },
          { binding: 4, resource: { buffer: this.table('masks') } },
          { binding: 5, resource: { buffer: this.table('images') } },
          { binding: 6, resource: { buffer: this.table('islands') } },
          { binding: 7, resource: r.maskTex.createView({ dimension: '2d-array' }) },
          { binding: 8, resource: r.thumbTex.createView({ dimension: '2d-array' }) },
          { binding: 9, resource: r.fullTex.createView({ dimension: '2d-array' }) },
          { binding: 10, resource: r.islandTex.createView({ dimension: '2d-array' }) },
          { binding: 11, resource: r.linear }
        ]
      })
    const blit = (sampler: GPUSampler) =>
      d.createBindGroup({
        layout: this.pipelines.blitScreen.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: r.uniforms, size: 32 } },
          { binding: 1, resource: { buffer: r.quads } },
          { binding: 2, resource: r.cacheTex.createView({ dimension: '2d-array' }) },
          { binding: 3, resource: sampler }
        ]
      })
    this.bindGroups = {
      uberScreen: uber(this.pipelines.uberScreen),
      uberCache: uber(this.pipelines.uberCache),
      blit: blit(r.linear),
      blitExact: blit(r.nearest)
    }
    return this.bindGroups
  }

  submit(passes: Pass[], quads: Float32Array): number {
    const d = this.device
    const r = this.resources
    if (quads.length > 0)
      d.queue.writeBuffer(r.quads, 0, quads, 0, Math.min(quads.length, MAX_QUADS * 12))
    let draws = 0
    let query = 0
    const U = new Float32Array(8)
    for (const [index, p] of passes.entries()) {
      const screen = p.target === 'screen'
      U[0] = p.view.scale
      U[1] = p.view.panX
      U[2] = p.view.panY
      U[3] = p.view.glyphMin
      U[4] = screen ? this.width : TILE
      U[5] = screen ? this.height : TILE
      U[7] = p.view.gamma
      // Each pass reads its view from the one uniform slot, written just before it is submitted.
      d.queue.writeBuffer(r.uniforms, 0, U)
      const encoder = d.createCommandEncoder()
      const timed = r.querySet !== null && query + 2 <= QUERIES
      const pass = this.beginPass(encoder, p, timed ? query : -1)
      if (timed) query += 2
      draws += this.encodeItems(pass, p.items, screen)
      pass.end()
      const last = index === passes.length - 1
      if (last && query > 0) this.readTimes(encoder, query)
      d.queue.submit([encoder.finish()])
    }
    return draws
  }

  /** Begins a pass into its target, writing timestamps at `query` unless it is -1. */
  private beginPass(encoder: GPUCommandEncoder, p: Pass, query: number): GPURenderPassEncoder {
    const r = this.resources
    const view =
      p.target === 'screen'
        ? this.context.getCurrentTexture().createView()
        : r.cacheViews[p.target.slot]
    const [cr, cg, cb, ca] = p.clear
    const querySet = query >= 0 ? r.querySet : null
    return encoder.beginRenderPass({
      colorAttachments: [
        { view, loadOp: 'clear', storeOp: 'store', clearValue: { r: cr, g: cg, b: cb, a: ca } }
      ],
      timestampWrites: querySet
        ? { querySet, beginningOfPassWriteIndex: query, endOfPassWriteIndex: query + 1 }
        : undefined
    })
  }

  /** Encodes a pass's items: instance ranges, and on screen cached tiles; returns the draws. */
  private encodeItems(pass: GPURenderPassEncoder, items: PassItem[], screen: boolean): number {
    const groups = this.ensureBindGroups()
    let draws = 0
    let uberBound = false
    for (const item of items) {
      if ('ranges' in item) {
        if (!uberBound) {
          pass.setPipeline(screen ? this.pipelines.uberScreen : this.pipelines.uberCache)
          pass.setBindGroup(0, screen ? groups.uberScreen : groups.uberCache)
          uberBound = true
        }
        for (const [first, count] of item.ranges) {
          pass.draw(6, count, 0, first)
          draws++
        }
      } else if (screen) {
        pass.setPipeline(this.pipelines.blitScreen)
        pass.setBindGroup(0, item.exact ? groups.blitExact : groups.blit)
        uberBound = false
        pass.draw(6, item.quads[1], 0, item.quads[0])
        draws++
      }
    }
    return draws
  }

  private readTimes(encoder: GPUCommandEncoder, count: number) {
    const r = this.resources
    if (!r.querySet || !r.resolve) return
    let read = this.readbacks.find((candidate) => !candidate.busy)
    if (!read) {
      if (this.readbacks.length >= 4) return
      read = {
        buffer: this.device.createBuffer({
          size: QUERIES * 8,
          usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ
        }),
        busy: false
      }
      this.readbacks.push(read)
    }
    encoder.resolveQuerySet(r.querySet, 0, count, r.resolve, 0)
    encoder.copyBufferToBuffer(r.resolve, 0, read.buffer, 0, count * 8)
    read.busy = true
    const target = read
    queueMicrotask(() => {
      target.buffer
        .mapAsync(GPUMapMode.READ)
        .then(() => {
          const times = new BigUint64Array(target.buffer.getMappedRange(0, count * 8))
          let ns = 0
          for (let i = 0; i + 1 < count; i += 2) ns += Number(times[i + 1] - times[i])
          this.gpuTimes.push(ns / 1e6)
          target.buffer.unmap()
          target.busy = false
          return undefined
        })
        .catch(() => {
          target.busy = false
        })
    })
  }

  takeGpuTimes(): number[] {
    const times = this.gpuTimes
    this.gpuTimes = []
    return times
  }

  dispose(): void {
    this.context.unconfigure()
    this.device.destroy()
  }

  get preferredFormat(): GPUTextureFormat {
    return this.format
  }

  get hasTimestamps(): boolean {
    return this.timestamps
  }
}
