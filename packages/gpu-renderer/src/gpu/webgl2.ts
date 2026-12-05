import type { ImageUpload } from '#gpu-renderer/atlas/images'
import type { IslandUpload } from '#gpu-renderer/atlas/islands'
import type { MaskUpload } from '#gpu-renderer/atlas/masks'
import type { BackendPlan, GpuBackend, Pass, TableName } from '#gpu-renderer/gpu/backend'
import { BLIT_FS, BLIT_VS, TABLE_W, UBER_FS, UBER_VS } from '#gpu-renderer/gpu/glsl'
import {
  IMAGE_PAGE,
  INSTANCE_BYTES,
  INSTANCE_FLOATS,
  ISLAND_PAGE,
  MASK_PAGE,
  POOL_PAGE_INSTANCES,
  TILE
} from '#gpu-renderer/layout'

// WebGL2, the same interface and shader math as WebGPU. The instance pool is vertex buffers of
// POOL_PAGE_INSTANCES each, made as they are first written and read as per-instance integer
// attributes re-pointed per draw (WebGL2 has no base instance), so a draw or write that crosses a
// page splits there. Tables are RGBA32F textures; cache slots are layers of an array texture,
// drawn through a framebuffer each.

interface Program {
  program: WebGLProgram
  uniforms: Map<string, WebGLUniformLocation>
}

interface Table {
  texture: WebGLTexture
  rows: number
}

interface Timer {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
}

export class WebGL2Backend implements GpuBackend {
  readonly name = 'webgl2'
  readonly bytes: Record<string, number> = { pool: 0 }
  compileMs = 0
  cacheSlots = 0
  private width = 1
  private height = 1
  private readonly tables = new Map<TableName, Table>()
  private readonly poolPages: Array<WebGLBuffer | null> = []
  private readonly framebuffers: WebGLFramebuffer[] = []
  private readonly pending: WebGLQuery[] = []
  private gpuTimes: number[] = []
  private gone = false

  private constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly uber: Program,
    private readonly blit: Program,
    private readonly vao: WebGLVertexArrayObject,
    private readonly blitVao: WebGLVertexArrayObject,
    private readonly textures: {
      masks: WebGLTexture
      thumbs: WebGLTexture
      full: WebGLTexture
      islands: WebGLTexture
      cache: WebGLTexture
      quads: WebGLTexture
    },
    private readonly maxPoolPages: number,
    private readonly timer: Timer | null
  ) {}

  static create(canvas: HTMLCanvasElement, plan: BackendPlan): WebGL2Backend | null {
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: 'high-performance'
    })
    if (!gl) return null
    gl.getExtension('EXT_color_buffer_float')
    const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Timer | null
    const t0 = performance.now()
    const uber = compile(gl, UBER_VS, UBER_FS)
    const blit = compile(gl, BLIT_VS, BLIT_FS)
    const vao = gl.createVertexArray()
    const blitVao = gl.createVertexArray()
    if (!uber || !blit) return null
    const compileMs = performance.now() - t0
    gl.bindVertexArray(vao)
    for (let a = 0; a < 4; a++) {
      gl.enableVertexAttribArray(a)
      gl.vertexAttribDivisor(a, 1)
    }
    gl.bindVertexArray(null)
    const layers = Math.max(
      1,
      Math.min(plan.cacheSlots, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) as number)
    )
    const array = (size: number, pages: number, internal: number) => {
      const texture = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture)
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, internal, size, size, Math.max(1, pages))
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      return texture
    }
    const backend = new WebGL2Backend(
      gl,
      uber,
      blit,
      vao,
      blitVao,
      {
        masks: array(MASK_PAGE, plan.maskPages, gl.R8),
        thumbs: array(IMAGE_PAGE, plan.thumbPages, gl.RGBA8),
        full: array(IMAGE_PAGE, plan.fullPages, gl.RGBA8),
        islands: array(ISLAND_PAGE, plan.islandPages, gl.RGBA8),
        cache: array(TILE, layers, gl.RGBA8),
        quads: tableTexture(gl)
      },
      Math.max(1, Math.floor(plan.poolBytes / (POOL_PAGE_INSTANCES * INSTANCE_BYTES))),
      timer
    )
    backend.compileMs = compileMs
    backend.cacheSlots = layers
    const b = backend.bytes
    b.masks = MASK_PAGE * MASK_PAGE * plan.maskPages
    b.images = IMAGE_PAGE * IMAGE_PAGE * 4 * (plan.thumbPages + plan.fullPages)
    b.islands = ISLAND_PAGE * ISLAND_PAGE * 4 * plan.islandPages
    b.cache = TILE * TILE * 4 * layers
    b.pool = 0
    canvas.addEventListener('webglcontextlost', () => {
      backend.gone = true
    })
    for (const name of ['groups', 'clips', 'masks', 'images', 'islands'] as const)
      backend.setTable(name, new Float32Array(16))
    backend.resize(canvas.width, canvas.height)
    return backend
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width)
    this.height = Math.max(1, height)
    this.bytes.swapchain = this.width * this.height * 4 * 3
  }

  lost(): boolean {
    return this.gone || this.gl.isContextLost()
  }

  setTable(name: TableName, data: Float32Array): void {
    const gl = this.gl
    let table = this.tables.get(name)
    if (!table) {
      table = { texture: tableTexture(gl), rows: 0 }
      this.tables.set(name, table)
    }
    const rows = Math.max(1, Math.ceil(data.length / 4 / TABLE_W))
    gl.bindTexture(gl.TEXTURE_2D, table.texture)
    if (rows > table.rows) {
      const cap = Math.max(rows, table.rows * 2)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, TABLE_W, cap, 0, gl.RGBA, gl.FLOAT, null)
      table.rows = cap
      this.bytes[`table_${name}`] = TABLE_W * cap * 16
    }
    const padded = new Float32Array(rows * TABLE_W * 4)
    padded.set(data.subarray(0, Math.min(data.length, padded.length)))
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TABLE_W, rows, gl.RGBA, gl.FLOAT, padded)
  }

  writeTable(name: TableName, data: Float32Array, from: number, to: number): void {
    const table = this.tables.get(name)
    const r0 = Math.floor(from / 4 / TABLE_W)
    const r1 = Math.ceil(to / 4 / TABLE_W)
    if (!table || r1 > table.rows) {
      this.setTable(name, data)
      return
    }
    if (r1 <= r0) return
    const gl = this.gl
    const sub = new Float32Array((r1 - r0) * TABLE_W * 4)
    sub.set(data.subarray(r0 * TABLE_W * 4, Math.min(data.length, r1 * TABLE_W * 4)))
    gl.bindTexture(gl.TEXTURE_2D, table.texture)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, r0, TABLE_W, r1 - r0, gl.RGBA, gl.FLOAT, sub)
  }

  private poolPage(page: number): WebGLBuffer | null {
    const existing = this.poolPages[page]
    if (existing) return existing
    if (page >= this.maxPoolPages) return null
    const gl = this.gl
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, POOL_PAGE_INSTANCES * INSTANCE_BYTES, gl.DYNAMIC_DRAW)
    this.poolPages[page] = buffer
    this.bytes.pool += POOL_PAGE_INSTANCES * INSTANCE_BYTES
    return buffer
  }

  writePool(first: number, data: Float32Array): void {
    const gl = this.gl
    const count = data.length / INSTANCE_FLOATS
    let done = 0
    while (done < count) {
      const at = first + done
      const page = Math.floor(at / POOL_PAGE_INSTANCES)
      const offset = at % POOL_PAGE_INSTANCES
      const n = Math.min(count - done, POOL_PAGE_INSTANCES - offset)
      const buffer = this.poolPage(page)
      if (!buffer) return
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferSubData(
        gl.ARRAY_BUFFER,
        offset * INSTANCE_BYTES,
        data.subarray(done * INSTANCE_FLOATS, (done + n) * INSTANCE_FLOATS)
      )
      done += n
    }
  }

  uploadMask(u: MaskUpload): void {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.textures.masks)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      u.x,
      u.y,
      u.page,
      u.w,
      u.h,
      1,
      gl.RED,
      gl.UNSIGNED_BYTE,
      u.data
    )
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
  }

  uploadImage(u: ImageUpload): void {
    const gl = this.gl
    gl.bindTexture(
      gl.TEXTURE_2D_ARRAY,
      u.tier === 'thumb' ? this.textures.thumbs : this.textures.full
    )
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      u.x,
      u.y,
      u.page,
      u.w,
      u.h,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      u.source
    )
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
  }

  uploadIsland(u: IslandUpload): void {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.textures.islands)
    gl.texSubImage3D(
      gl.TEXTURE_2D_ARRAY,
      0,
      u.x,
      u.y,
      u.page,
      u.w,
      u.h,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      u.data
    )
  }

  private framebuffer(slot: number): WebGLFramebuffer {
    const existing = this.framebuffers.at(slot)
    if (existing) return existing
    const gl = this.gl
    const fb = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.textures.cache, 0, slot)
    this.framebuffers[slot] = fb
    return fb
  }

  private bindUber(pass: Pass, width: number, height: number, offscreen: boolean) {
    const gl = this.gl
    const { program, uniforms } = this.uber
    gl.useProgram(program)
    const v = pass.view
    gl.uniform4f(uniforms.get('uView') ?? null, v.scale, v.panX, v.panY, v.glyphMin)
    gl.uniform4f(uniforms.get('uSize') ?? null, width, height, offscreen ? 1 : 0, v.gamma)
    const units: Array<[string, number, WebGLTexture | undefined]> = [
      ['tGroups', gl.TEXTURE_2D, this.tables.get('groups')?.texture],
      ['tClips', gl.TEXTURE_2D, this.tables.get('clips')?.texture],
      ['tMasks', gl.TEXTURE_2D, this.tables.get('masks')?.texture],
      ['tImages', gl.TEXTURE_2D, this.tables.get('images')?.texture],
      ['tIslands', gl.TEXTURE_2D, this.tables.get('islands')?.texture],
      ['tMaskTex', gl.TEXTURE_2D_ARRAY, this.textures.masks],
      ['tThumb', gl.TEXTURE_2D_ARRAY, this.textures.thumbs],
      ['tFull', gl.TEXTURE_2D_ARRAY, this.textures.full],
      ['tIslandTex', gl.TEXTURE_2D_ARRAY, this.textures.islands]
    ]
    units.forEach(([name, target, texture], i) => {
      gl.activeTexture(gl.TEXTURE0 + i)
      gl.bindTexture(target, texture ?? null)
      gl.uniform1i(uniforms.get(name) ?? null, i)
    })
    gl.bindVertexArray(this.vao)
  }

  private drawRange(first: number, count: number): number {
    const gl = this.gl
    let draws = 0
    let done = 0
    while (done < count) {
      const at = first + done
      const page = Math.floor(at / POOL_PAGE_INSTANCES)
      const offset = at % POOL_PAGE_INSTANCES
      const n = Math.min(count - done, POOL_PAGE_INSTANCES - offset)
      const buffer = this.poolPages[page]
      if (buffer) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
        for (let a = 0; a < 4; a++)
          gl.vertexAttribIPointer(
            a,
            4,
            gl.UNSIGNED_INT,
            INSTANCE_BYTES,
            offset * INSTANCE_BYTES + a * 16
          )
        gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, n)
        draws++
      }
      done += n
    }
    return draws
  }

  submit(passes: Pass[], quads: Float32Array): number {
    const gl = this.gl
    let draws = 0
    if (quads.length > 0) {
      gl.bindTexture(gl.TEXTURE_2D, this.textures.quads)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, quads.length / 4, 1, 0, gl.RGBA, gl.FLOAT, quads)
    }
    let query: WebGLQuery | null = null
    if (this.timer) {
      query = gl.createQuery()
      gl.beginQuery(this.timer.TIME_ELAPSED_EXT, query)
    }
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    for (const p of passes) {
      const screen = p.target === 'screen'
      const w = screen ? this.width : TILE
      const h = screen ? this.height : TILE
      gl.bindFramebuffer(
        gl.FRAMEBUFFER,
        p.target === 'screen' ? null : this.framebuffer(p.target.slot)
      )
      gl.viewport(0, 0, w, h)
      gl.clearColor(p.clear[0], p.clear[1], p.clear[2], p.clear[3])
      gl.clear(gl.COLOR_BUFFER_BIT)
      let bound: 'uber' | 'blit' | null = null
      for (const item of p.items) {
        if ('ranges' in item) {
          if (bound !== 'uber') {
            this.bindUber(p, w, h, !screen)
            bound = 'uber'
          }
          for (const [first, count] of item.ranges) draws += this.drawRange(first, count)
        } else if (screen) {
          const { program, uniforms } = this.blit
          gl.useProgram(program)
          gl.uniform4f(uniforms.get('uView') ?? null, p.view.scale, p.view.panX, p.view.panY, 0)
          gl.uniform4f(uniforms.get('uSize') ?? null, w, h, 0, item.quads[0])
          gl.activeTexture(gl.TEXTURE0)
          gl.bindTexture(gl.TEXTURE_2D, this.textures.quads)
          gl.uniform1i(uniforms.get('tQuads') ?? null, 0)
          gl.activeTexture(gl.TEXTURE1)
          gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.textures.cache)
          const filter = item.exact ? gl.NEAREST : gl.LINEAR
          gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, filter)
          gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, filter)
          gl.uniform1i(uniforms.get('tCache') ?? null, 1)
          gl.bindVertexArray(this.blitVao)
          gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, item.quads[1])
          draws++
          bound = 'blit'
        }
      }
    }
    gl.bindVertexArray(null)
    if (this.timer && query) {
      gl.endQuery(this.timer.TIME_ELAPSED_EXT)
      this.pending.push(query)
    }
    this.poll()
    return draws
  }

  private poll() {
    const gl = this.gl
    const timer = this.timer
    if (!timer) return
    while (this.pending.length > 0) {
      const query = this.pending[0]
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) break
      if (!gl.getParameter(timer.GPU_DISJOINT_EXT))
        this.gpuTimes.push((gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6)
      gl.deleteQuery(query)
      this.pending.shift()
    }
  }

  takeGpuTimes(): number[] {
    this.poll()
    const times = this.gpuTimes
    this.gpuTimes = []
    return times
  }

  dispose(): void {
    const gl = this.gl
    for (const buffer of this.poolPages) if (buffer) gl.deleteBuffer(buffer)
    for (const fb of this.framebuffers) gl.deleteFramebuffer(fb)
    for (const table of this.tables.values()) gl.deleteTexture(table.texture)
    for (const texture of Object.values(this.textures)) gl.deleteTexture(texture)
    gl.deleteProgram(this.uber.program)
    gl.deleteProgram(this.blit.program)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

function tableTexture(gl: WebGL2RenderingContext): WebGLTexture {
  const texture = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, texture)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  return texture
}

function compile(gl: WebGL2RenderingContext, vs: string, fs: string): Program | null {
  const program = gl.createProgram()
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs]
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader) ?? 'shader did not compile')
    }
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(program) ?? 'program did not link')
  }
  const uniforms = new Map<string, WebGLUniformLocation>()
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i)
    const location = info ? gl.getUniformLocation(program, info.name) : null
    if (info && location) uniforms.set(info.name, location)
  }
  return { program, uniforms }
}
