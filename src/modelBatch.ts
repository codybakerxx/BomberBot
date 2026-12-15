/**
 * Shared WebGL 1 path for indexed meshes. One upload at setup, one batch of
 * 12 floats per instance while playing. Without instancing use constant attributes.
 * All meshes use position, normal and three material parameters per vertex.
 */
export class ModelBatch {
  private readonly mesh: WebGLBuffer;
  private readonly elements: WebGLBuffer;
  private readonly instances: WebGLBuffer;
  private readonly program: WebGLProgram;
  private readonly ext: ANGLE_instanced_arrays | null;
  private readonly count: number;
  private readonly uniforms: Record<string, WebGLUniformLocation | null> = {};
  private data = new Float32Array(12 * 24);
  private used = 0;

  constructor(
    private gl: WebGLRenderingContext,
    private lightTiles: number,
    { vertices, indices }: { vertices: Float32Array; indices: Uint16Array },
    vertex: string,
    fragment: string,
  ) {
    const p = (this.program = gl.createProgram()!);
    for (const [type, src] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'Model shader');
      gl.attachShader(p, shader);
      gl.deleteShader(shader);
    }
    ['position', 'normal', 'part', 'origin', 'paint', 'motion'].forEach((name, i) => gl.bindAttribLocation(p, i, name));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'Model link');
    for (const name of ['eye', 'axes', 'lens', 'mist', 'daylight', 'lightmap', 'lightScale'])
      this.uniforms[name] = gl.getUniformLocation(p, name);
    this.ext = gl.getExtension('ANGLE_instanced_arrays');
    this.count = indices.length;
    this.mesh = gl.createBuffer()!;
    this.instances = gl.createBuffer()!;
    this.elements = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.elements);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  }

  /** Centre, scale or pose, RGB with one parameter, and four model-specific values. */
  protected queue(
    x: number,
    y: number,
    z: number,
    w: number,
    color: number,
    a0: number,
    a1: number,
    a2: number,
    a3: number,
    a4: number,
  ): void {
    const i = this.used;
    if (i === this.data.length) {
      const next = new Float32Array(i * 2);
      next.set(this.data);
      this.data = next;
    }
    const a = this.data;
    a[i] = x;
    a[i + 1] = y;
    a[i + 2] = z;
    a[i + 3] = w;
    a[i + 4] = (color >> 16) / 255;
    a[i + 5] = ((color >> 8) & 255) / 255;
    a[i + 6] = (color & 255) / 255;
    a[i + 7] = a0;
    a[i + 8] = a1;
    a[i + 9] = a2;
    a[i + 10] = a3;
    a[i + 11] = a4;
    this.used += 12;
  }

  draw(
    x: number,
    y: number,
    z: number,
    cos: number,
    sin: number,
    tilt: number,
    lens: number,
    aspect: number,
    mist: number,
    daylight: number,
  ): void {
    if (!this.used) return;
    const gl = this.gl,
      u = this.uniforms,
      ext = this.ext;
    gl.useProgram(this.program);
    gl.uniform3f(u.eye, x, y, z);
    gl.uniform4f(u.axes, cos, sin, Math.cos(tilt), Math.sin(tilt));
    gl.uniform2f(u.lens, lens, lens * aspect);
    gl.uniform1i(u.lightmap, 1);
    gl.uniform1f(u.lightScale, 1 / this.lightTiles);
    gl.uniform3f(u.mist, (mist >> 16) / 255, ((mist >> 8) & 255) / 255, (mist & 255) / 255);
    gl.uniform1f(u.daylight, daylight);
    gl.enable(gl.CULL_FACE);
    // Model space has +Y towards the viewer, reversing the arena winding.
    gl.frontFace(gl.CW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.elements);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 9 * 4, i * 12);
    }
    if (ext) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.instances);
      gl.bufferData(gl.ARRAY_BUFFER, this.data.subarray(0, this.used), gl.STREAM_DRAW);
      for (let i = 3; i < 6; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 48, (i - 3) * 16);
        ext.vertexAttribDivisorANGLE(i, 1);
      }
      ext.drawElementsInstancedANGLE(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0, this.used / 12);
      for (let i = 3; i < 6; i++) {
        ext.vertexAttribDivisorANGLE(i, 0);
        gl.disableVertexAttribArray(i);
      }
    } else {
      for (let i = 0; i < this.used; i += 12) {
        for (let j = 0; j < 3; j++) gl.vertexAttrib4fv(j + 3, this.data.subarray(i + 4 * j, i + 4 * j + 4));
        gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
      }
    }
    gl.frontFace(gl.CCW);
    gl.disable(gl.CULL_FACE);
    this.used = 0;
  }
}
