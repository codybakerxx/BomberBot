/** Expand the Three.js profiles once per WebGL context. All colours and fuse lengths
 * share these buffers, including thrown, decoy and carried bombs. Local Z points up. */
import { ORB, SOCKET, SOCKET_TILT, WICK } from './bombShape';
import { strand, STRAND_RADIUS, WICK_STEPS } from './bomb';
import { ModelBatch } from './modelBatch';

export function bombMesh(): { vertices: Float32Array; indices: Uint16Array } {
  const v: number[] = [],
    ix: number[] = [];
  function rings(rows: number, segments: number, point: (j: number, u: number, c: number, s: number) => void) {
    for (let j = 0; j < rows; j++) {
      const start = v.length / 9;
      // Repeat the first point at the seam for a continuous angular texture coordinate.
      for (let i = 0; i <= segments; i++) {
        const u = i / segments,
          angle = u * 2 * Math.PI;
        point(j, u, Math.cos(angle), Math.sin(angle));
        if (i && j) {
          const d = start + i,
            a = d - segments - 1;
          ix.push(a - 1, a, d, a - 1, d, d - 1);
        }
      }
    }
  }
  rings(ORB.length, 32, (i, u, c, s) => {
    const [r, z, n, h] = ORB[i];
    v.push(r * c, r * s, z, n * c, n * s, h, 0, z, u);
  });
  const co = Math.cos(SOCKET_TILT),
    si = Math.sin(SOCKET_TILT);
  rings(SOCKET.length, 24, (i, u, c, s) => {
    const [r, z, n, h] = SOCKET[i];
    v.push(r * c * co + z * si, r * s, z * co - r * c * si, n * c * co + h * si, n * s, h * co - n * c * si, 1, z, u);
  });
  for (let cord = 0; cord < 3; cord++) {
    const path = WICK.map((_, i) => strand(i, cord));
    rings(path.length, 7, (i, u, c, s) => {
      const p = path[i],
        [, , nx, nz] = WICK[i];
      const r = STRAND_RADIUS;
      // Cross section perpendicular to the centre line. Darken the crevices between cords.
      v.push(p.x + r * c * nx, p.y + r * s, p.z + r * c * nz, c * nx, s, c * nz, 2, i / WICK_STEPS, c * p.u + s * p.v);
    });
  }
  return { vertices: new Float32Array(v), indices: new Uint16Array(ix) };
}

const VERTEX = `
attribute vec3 position, normal, part;
attribute vec4 origin, paint, motion;
uniform vec3 eye;
uniform vec4 axes;
uniform vec2 lens;
uniform float lightScale;
varying mediump vec3 n, v, p, detail, atmosphere;
varying mediump vec4 owner, burn;
void main() {
  vec2 right=axes.xy, front=vec2(-right.y,right.x);
  vec3 world=origin.xyz+origin.w*vec3(position.x*right+position.y*front,position.z);
  vec3 d=world-eye;
  float across=dot(d.xy,right), ahead=-dot(d.xy,front);
  float depth=ahead*axes.z-d.z*axes.w;
  gl_Position=vec4(across*lens.x,(ahead*axes.w+d.z*axes.z)*lens.y,1.001*depth-.07,depth);
  n=normal;
  v=vec3(-across,ahead,-d.z);
  p=position;
  owner=paint;
  burn=motion;
  detail=part;
  atmosphere=vec3((world.xy+.5)*lightScale,min(.55,max(0.,length(d.xy)-2.)*.031));
}`;

const FRAGMENT = `
precision mediump float;
uniform vec3 mist;
uniform float daylight;
uniform sampler2D lightmap;
varying mediump vec3 n, v, p, detail, atmosphere;
varying mediump vec4 owner, burn;
const vec3 amber=vec3(1.,.39,.054);
const vec3 blue=vec3(.53,.71,1.);
float line(float d,float width,float soft) {return 1.-smoothstep(width,width+soft,abs(d));}
void main() {
  vec3 N=normalize(n), V=normalize(v);
  vec3 R=reflect(-V,N);
  float nv=clamp(dot(N,V),0.,1.);
  float edge=1.-nv;
  float key=dot(N,vec3(-.55,.43,.71))*.5+.5;
  vec3 delta=p-vec3(burn.x,0.,burn.y);
  float nearFire=burn.w/(1.+dot(delta,delta)*7.);
  vec3 col;
  if (detail.x<.5) {
    // Blue-black iron, soft overhead strip, reflected horizon, second warm edge.
    float up=smoothstep(-.36,.82,R.z);
    col=mix(vec3(.022,.027,.048),vec3(.117,.153,.218),up)*(.6+.55*key);
    col+=blue*.49*edge*edge*(.67+.33*N.z);
    col+=blue*.082*line(R.z+.3,.028,.27);
    float box=length((R.xy-vec2(-.59,.39))*vec2(1.16,1.68));
    col+=vec3(.83,.91,1.)*smoothstep(.14,.52,R.z)*(.13*line(box,.26,.47)+.69*line(box,.21,.04));
    col+=blue*.6*line(R.x-.87,.038,.047)*smoothstep(-.12,.62,R.z)*smoothstep(-.25,.27,R.y);
    col+=vec3(.34,.44,.58)*line(nv,.012,.057);
    // Recess around the socket and a thin machined seam above the owner light.
    float socket=dot(N,vec3(.3913,0.,.9203));
    col*=1.-.75*smoothstep(.908,.96,socket);
    // Narrow service groove with recessed fasteners, well above the lit ring.
    float groove=abs(p.z-.075);
    float studs=length(vec2((fract(detail.z*12.+.5)-.5)*.52,groove));
    col*=1.-.52*line(groove,.003,.009);
    col+=vec3(.2,.23,.32)*line(p.z-.061,.002,.009)*key;
    col=mix(col,vec3(.018,.025,.043),line(studs,.037,.008));
    col+=vec3(.46,.55,.69)*key*line(studs-.025,.005,.006);
    float k=p.z+.25;
    float aa=clamp(.008*length(v),.007,.055);
    col*=1.-.66*line(k,.107,aa);
    col+=vec3(.52,.63,.83)*line(abs(k)-.126,.004,aa)*key;
    col+=amber*nearFire*.85+vec3(.9,.079,.022)*burn.z*(.65+.35*key);
    col+=owner.rgb*(.29*line(k,.04,.36)+.81*line(k,.058,aa));
    col+=vec3(.46)*line(k-.032,.006,aa);
    col*=.52+.48*smoothstep(-.98,-.56,N.z);
  } else if (detail.x<1.5) {
    // Two polished lips, a fluted barrel, and a dark channel at its base.
    float h=detail.y;
    float teeth=smoothstep(.1,.6,cos(detail.z*150.796));
    float grip=smoothstep(1.06,1.073,h)*(1.-smoothstep(1.149,1.164,h));
    float steel=.28+.33*key+.44*line(R.x+.76,.092,.2)+.32*line(R.x-.81,.08,.09);
    col=vec3(.78,.87,1.)*steel*(1.-grip*(.17+.29*teeth));
    col*=1.-.73*line(h-1.039,.014,.012);
    col+=vec3(.3)*line(h-1.17,.003,.01);
    col+=amber*nearFire*.64;
  } else {
    float left=owner.w-detail.y;
    if (left<0.) discard;
    float ridges=.83+.17*detail.z;
    float fibre=.92+.08*cos(147.*detail.y+9.*detail.z);
    col=mix(vec3(.31,.14,.052),vec3(1.,.817,.51),key)*ridges*fibre;
    col*=.57+.43*smoothstep(-.22,.5,detail.z);
    col*=.36+.64*smoothstep(.01,.112,left);
    col+=vec3(1.,.21,.014)*(.34*nearFire+1.24*line(left,.024,.031));
  }
  col=mix(col,mist,atmosphere.z);
  if(daylight>=0.) col*=texture2D(lightmap,atmosphere.xy).rgb;
  gl_FragColor=vec4(col,1.);
}`;

export class BombModels extends ModelBatch {
  constructor(gl: WebGLRenderingContext, lightTiles: number) {
    super(gl, lightTiles, bombMesh(), VERTEX, FRAGMENT);
  }
  add(
    x: number,
    y: number,
    z: number,
    r: number,
    color: number,
    share: number,
    tipX: number,
    tipZ: number,
    heat: number,
    glow: number,
  ): void {
    this.queue(x, y, z, r, color, share, tipX, tipZ, heat, glow);
  }
}
