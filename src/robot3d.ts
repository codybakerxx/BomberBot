/**
 * First person's version of the robot in robot.ts. Use one indexed model for every colour and pose.
 * The mesh is made once, in thousandths of the standing height. X runs across the chest, Y points
 * out of the visor, Z goes from the floor to the top of the glass. The walk pivots at the hips and
 * shoulders in the vertex shader. Nothing here reads or changes the match.
 */
export const HEAD_TOP = 1.16;

type Point = [number, number, number];
// Height, half width, half depth, displacement across and forward, and light left at a joint.
type Ring = [number, number, number?, number?, number?, number?];
const ENAMEL = 0,
  RUBBER = 1,
  GRAPHITE = 2,
  LED = 3,
  GLASS = 4,
  GOLD = 5,
  CAP = 6;
const TORSO = 0,
  HIP = 1,
  SHOULDER = 2,
  BOOT = 3,
  CROWN = 4;
const STRIDE = 9; // position xyz, normal xyz, material, signed joint, ambient light
const PI = Math.PI;

export function robotMesh(): { vertices: Float32Array; indices: Uint16Array } {
  const verts: number[] = [],
    indices: number[] = [];
  let joint = TORSO;

  // A stack of round or flattened rings, or eight hard-edged planes for the bevelled plates.
  // A tilt about Y lets the shoulder pads and forearms sit at the same slant as the arms.
  function shell(material: number, x: number, y: number, z: number, rows: Ring[], segments = 12, power = 1, tilt = 0): void {
    const co = Math.cos(tilt),
      si = Math.sin(tilt);
    const sides = power === 0 ? 8 : segments;
    const coordinate = (v: number, bevel: number) => {
      const a = Math.abs(v);
      if (!power) return Math.sign(v) * (a > 0.5 ? 1 : bevel);
      return a < 1e-8 ? 0 : Math.sign(v) * Math.pow(a, power);
    };
    const rings = rows.map(([h, w, d = w, u = 0, v = 0]) => {
      const points: Point[] = [];
      for (let i = 0; i < sides; i++) {
        const a = ((i + (power ? 0 : 0.5)) * PI * 2) / sides;
        const px = u + w * coordinate(Math.cos(a), 0.742);
        const py = v + d * coordinate(Math.sin(a), 0.65);
        points.push([x + co * px + si * h, y + py, z + co * h - si * px]);
      }
      return points;
    });
    const vertex = (p: Point, nx: number, ny: number, nz: number, ao: number) => {
      const len = Math.hypot(nx, ny, nz) || 1;
      verts.push(...p, nx / len, ny / len, nz / len, material, joint, ao);
    };
    const normal = (a: Point, b: Point, c: Point, d: Point): Point => {
      const ux = b[0] - a[0],
        uy = b[1] - a[1],
        uz = b[2] - a[2];
      const vx = d[0] - c[0],
        vy = d[1] - c[1],
        vz = d[2] - c[2];
      return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    };
    const last = rows.length - 1;
    for (let j = 0; j <= last; j++) {
      const ring = rings[j],
        below = rings[Math.max(0, j - 1)],
        above = rings[Math.min(last, j + 1)];
      const start = verts.length / STRIDE,
        ao = rows[j][5] ?? 1;
      for (let i = 0; i < sides; i++) {
        const k = (i + 1) % sides;
        if (power) {
          const n = normal(ring[(i + sides - 1) % sides], ring[k], below[i], above[i]);
          vertex(ring[i], ...n, ao);
          if (j) indices.push(start + i - sides, start + k - sides, start + k, start + i - sides, start + k, start + i);
        } else if (j) {
          const n = normal(below[i], below[k], below[i], ring[i]);
          const a = verts.length / STRIDE;
          const lower = rows[j - 1][5] ?? 1;
          vertex(below[i], ...n, lower);
          vertex(below[k], ...n, lower);
          vertex(ring[k], ...n, ao);
          vertex(ring[i], ...n, ao);
          indices.push(a, a + 1, a + 2, a, a + 2, a + 3);
        }
      }
    }
    for (const j of [0, last]) {
      const sign = j ? 1 : -1,
        start = verts.length / STRIDE;
      for (const p of rings[j]) vertex(p, sign * si, 0, sign * co, rows[j][5] ?? 1);
      for (let i = 1; i < sides - 1; i++) indices.push(start, start + (j ? i : i + 1), start + (j ? i + 1 : i));
    }
  }

  // Continuous normals at the visor. The chin, gasket, light bar and glass share this surface.
  const dome: Ring[] = [];
  for (let i = 0; i <= 30; i++) {
    const a = (i / 30 - 0.5) * (PI - 0.02);
    dome.push([254 * Math.sin(a), 261 * Math.cos(a), 248 * Math.cos(a)]);
  }
  shell(GLASS, 0, 0, 746, dome, 56);
  shell(RUBBER, 0, 0, 0, [[467, 86], [471, 92], [489, 92], [497, 89], [504, 79]], 24);
  shell(GRAPHITE, 0, 0, 0, [[476, 92], [478, 93], [482, 93], [484, 92]], 24);
  // Painted chest, black undersuit, fitted waistband and recessed centre.
  shell(RUBBER, 0, 0, 0, [[303, 105, 63], [324, 115, 69], [359, 117, 72], [380, 110, 68]], 16, 0.5);
  shell(ENAMEL, 0, 0, 0, [
    [351, 112, 72], [365, 124, 89, 0, 0, 0.88], [441, 141, 92],
    [443, 141, 91, 0, 0, 1.08], [486, 119, 59, 0, 0, 1.01], [489, 107, 56, 0, 0, 0.83],
  ], 8, 0);
  shell(GRAPHITE, 0, 0, 0, [[285, 116, 68], [292, 132, 79], [320, 123, 74], [326, 119, 70]], 16, 0.49);
  shell(RUBBER, 0, 0, 0, [[245, 44, 61], [250, 49, 66], [300, 77, 82], [310, 77, 83], [315, 69, 79]], 8, 0);
  for (const s of [-1, 1]) {
    // Ribbed upper arm. Black inset in a domed shoulder, flared cuff and a curled glove.
    joint = s * SHOULDER;
    const piece = (mat: number, x: number, y: number, z: number, r: Ring[], power = 1, tilt = -0.37, n = 12) => shell(mat, s * x, y, z, r, n, power, s * tilt);
    piece(RUBBER, 193, 0, 450, [[-88, 38], [-60, 41], [-24, 46], [8, 44], [33, 30]]);
    for (const h of [-62, -45, -28])
      piece(GRAPHITE, 193, 0, 450, [[h, 42, 42, 0, 0, 0.22], [h + 3, 45], [h + 12, 45], [h + 14, 41, 41, 0, 0, 0.3]]);
    piece(RUBBER, 147, 0, 447, [[-46, 26], [-35, 41], [3, 48], [34, 40], [42, 24]], 1, 0);
    piece(GRAPHITE, 176, 0, 447, [[-47, 24], [-30, 46], [3, 55], [34, 41], [42, 22]], 1, 0);
    piece(ENAMEL, 195, 0, 458, [
      [-29, 56, 57, 0, 0, 0.53], [-26, 65, 64], [-13, 67, 66],
      [17, 64, 63], [43, 49, 50], [54, 28, 31], [57, 8, 9],
    ], 1, -0.48, 18);
    piece(GRAPHITE, 195, 0, 458, [[32, 51, 50], [42, 55, 54], [53, 44, 46], [62, 31, 33], [66, 11, 13]], 0.8, -0.5, 18);
    piece(RUBBER, 241, 3, 326, [[-31, 36], [-9, 40], [7, 44], [20, 38]], 1, -0.14);
    piece(ENAMEL, 235, 1, 361, [
      [-39, 49, 51, 0, 0, 0.55], [-32, 55, 56], [-25, 56, 56],
      [14, 53, 53], [38, 46, 46], [41, 42, 42, 0, 0, 0.84],
    ], 0.8, -0.28);
    piece(RUBBER, 238, 8, 280, [[-41, 26, 30], [-34, 40, 39], [0, 47, 42], [34, 39, 39], [44, 30, 34]], 0.76, 0.12);
    piece(ENAMEL, 257, 8, 286, [[-29, 23, 43, 0, 0, 0.67], [-24, 30, 50], [7, 30, 52], [28, 28, 49], [36, 23, 43]], 0.49, -0.09);
    for (let i = 0; i < 3; i++) {
      const x = 216 + i * 21,
        z = 245 + (i - 1) * (i - 1) * 4 - i * 1.5;
      piece(ENAMEL, x, 32, z, [[-19, 5, 13], [-14, 10, 22], [4, 11.5, 29], [16, 9, 24, 0, 0, 0.77]], 0.6, 0.5, 10);
    }
    piece(ENAMEL, 205, 38, 284, [[-18, 13, 14], [-13, 17, 17], [6, 18, 19], [20, 12, 15]], 0.85, 0.61, 10);
    piece(ENAMEL, 197, 43, 257, [[-13, 7, 9], [-9, 13, 13], [7, 14, 15], [12, 11, 13]], 0.8, -0.22, 10);

    // Split thigh and shin with an angular guard over the flexible dark knee.
    joint = s * HIP;
    piece(RUBBER, 97, 0, 222, [[-58, 43, 44], [0, 46, 45], [60, 44, 46]], 0.72, -0.19);
    piece(ENAMEL, 94, 0, 254, [[-48, 50, 50, 0, 0, 0.55], [-43, 57, 58], [20, 57, 58], [36, 54, 50], [42, 48, 45, 0, 0, 0.52]], 0.62, -0.27);
    piece(ENAMEL, 108, 0, 153, [[-52, 61, 60, 0, 0, 0.7], [-34, 60, 58], [4, 52, 54], [35, 51, 52], [44, 45, 46]], 0.62, -0.12);
    piece(RUBBER, 103, 36, 193, [[-34, 32, 27], [-17, 43, 30], [15, 42, 26], [32, 34, 22]], 0, -0.12);
    piece(ENAMEL, 103, 44, 193, [[-30, 32, 21, 0, 0, 0.73], [-24, 37, 27], [9, 38, 29], [27, 31, 23]], 0, -0.12);
    for (const edge of [-1, 1])
      piece(GRAPHITE, 109 + edge * 49, -3, 161, [[-40, 5, 10], [-30, 14, 22], [0, 17, 31], [29, 14, 22], [38, 5, 10]], 1, -0.12, 10);

    // Boot, continuous luminous sole and black rubber tread. The toe is wider than the ankle.
    joint = s * BOOT;
    const shoe = (mat: number, r: Ring[]) => piece(mat, 123, 27, 0, r, 0.61, 0, 20);
    shoe(RUBBER, [[0, 90, 113], [5, 101, 122], [14, 105, 125], [32, 105, 125], [41, 101, 122]]);
    shoe(LED, [[16, 105, 125], [18, 106, 126], [31, 106, 126], [34, 105, 125]]);
    shoe(CAP, [[34, 99, 119], [39, 102, 122], [60, 99, 118], [78, 89, 107, 0, -3], [95, 79, 92, 0, -10], [107, 69, 77, 0, -17], [121, 60, 60, 0, -24]]);
  }
  // The same mesh also serves the leader. Collapse the crown into the helmet for everyone else.
  joint = CROWN;
  shell(GOLD, 0, 0, 968, [[-10, 156], [0, 159], [14, 154], [43, 156], [52, 162]], 24);
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3;
    shell(GOLD, 142 * Math.sin(a), 142 * Math.cos(a), 1016, [[0, 25], [55, 7], [60, 12], [70, 6]], 8);
  }
  return { vertices: new Float32Array(verts), indices: new Uint16Array(indices) };
}

// Shared camera uniforms use the same convention as firstperson.ts. Only the model changes.
const VERTEX = `
attribute vec3 position, normal, part;
attribute vec4 origin, paint, motion;
uniform vec3 eye;
uniform vec4 axes;
uniform vec2 lens;
uniform float lightScale;
varying mediump vec3 N, look, suit, V;
varying mediump vec3 local;
varying mediump vec2 cell;
varying mediump float material, ao, haze;
void main() {
  vec3 p = position;
  vec3 n = normal;
  float joint = abs(part.y), side = sign(part.y);
  float swing = origin.w * side;
  float dip = -6.0 * origin.w * origin.w;
  if (joint == ${CROWN}.0) {
    n.xz = mat2(0.989,0.148,-0.148,0.989)*n.xz;
    p.xz = mat2(0.989,0.148,-0.148,0.989)*vec2(p.x,p.z-975.0)+vec2(0.,975.);
    p = mix(vec3(0.,0.,746.),p,paint.a);
  }
  if (joint == ${SHOULDER}.0 || joint == ${HIP}.0) {
    bool arm = joint == ${SHOULDER}.0;
    float a = arm ? -0.47*swing*(1.-.31*motion.z)+motion.z : 0.35*swing;
    float anchor = arm ? 450.0 : 287.0;
    mat2 r = mat2(cos(a),sin(a),-sin(a),cos(a));
    p.yz = r * (p.yz-vec2(0.,anchor)) + vec2(0.,anchor);
    if (arm) p.x += side*motion.z*13.;
    n.yz = r * n.yz;
  }
  if (joint == ${BOOT}.0) {
    p.y += 63.0*swing;
    p.z += max(0.,motion.w*side)*26.0;
  } else {
    p.z += dip;
    if (joint == ${HIP}.0) p.z += max(0.,motion.w*side)*max(0.,(287.-p.z)*0.126);
  }
  vec2 f = motion.xy, r = vec2(f.y, -f.x);
  vec3 world = origin.xyz + ${HEAD_TOP / 1000}*vec3(p.x*r+p.y*f,p.z);
  vec3 d = world-eye;
  float across = dot(d.xy,axes.xy);
  float ahead = dot(d.xy,vec2(axes.y,-axes.x));
  float depth = ahead*axes.z-d.z*axes.w;
  float up = ahead*axes.w+d.z*axes.z;
  gl_Position = vec4(across*lens.x, up*lens.y, 1.001*depth-0.07, depth);
  local = position*.001;
  N = n;
  V = vec3(-dot(d.xy,r),-dot(d.xy,f),-d.z);
  vec2 toEye = eye.xy-origin.xy;
  look = vec3(dot(toEye,r),dot(toEye,f),0.0);
  material = part.x;
  ao = part.z;
  suit = paint.rgb;
  cell = (world.xy+0.5)*lightScale;
  haze = min(.55, max(0.,length(d.xy)-2.)*.031);
}`;

const FRAGMENT = `
precision mediump float;
uniform vec3 mist;
uniform float daylight;
uniform sampler2D lightmap;
varying mediump vec3 N, look, suit, V;
varying mediump vec3 local;
varying mediump vec2 cell;
varying mediump float material, ao, haze;
const vec3 white = vec3(1.,.99,1.);
const vec3 cool = vec3(.70,.77,1.);

// Reflections of two curved soft boxes in the dark glass.
float strip(vec2 uv, vec2 a, vec2 b, float bend, float radius, float rounding) {
  vec2 axis = normalize(b-a);
  vec2 offset = uv-(a+b)*.5;
  float along = dot(offset,axis);
  float halfLength = length(b-a)*.5;
  float v = clamp(along/halfLength,-1.,1.);
  float across = dot(offset,vec2(-axis.y,axis.x)) - bend*(1.-v*v);
  vec2 q = abs(vec2(across,along))-vec2(radius-rounding,halfLength);
  return 1.-smoothstep(rounding-.006,rounding+.006,length(max(q,vec2(0.))));
}
vec3 glass(vec3 n, vec3 p, float nv, vec2 facing) {
  float edge = 1.-nv;
  vec3 c = vec3(.019,.018,.028);
  vec3 light = normalize(vec3(-.31,.85,.39));
  float angleFade = .67*smoothstep(.1,.57,abs(facing.x));
  c += vec3(.173,.17,.204)*(1.-angleFade)*pow(max(0.,dot(p,light)),14.);
  c += vec3(.15,.14,.16)*pow(edge,1.65);
  c += cool * (.046+.26*max(0.,p.z))*pow(edge,4.);
  float side = smoothstep(.055,.66,abs(facing.x));
  float angle = smoothstep(.08,.586,abs(facing.x))*smoothstep(.0,.46,facing.y);
  vec2 uv = p.xz;
  float a = angle;
  float small = strip(uv,mix(vec2(-.59,.49),vec2(-.405,.37),a),mix(vec2(-.395,.68),vec2(-.23,.47),a),
                      .022*(1.-a),mix(.057,.132,a),mix(.057,.018,a));
  float large = strip(uv,mix(vec2(.38,.68),vec2(.545,.55),a),mix(vec2(.733,.26),vec2(.56,-.46),a),
                      mix(.052,.068,a),mix(.066,.093,a),mix(.066,.018,a));
  c += mix(vec3(.515,.51,.56),vec3(.064,.07,.125),a)*small;
  c += mix(vec3(.9,.88,.94),vec3(.95,.925,1.)*(.75+.71*uv.y),a)*large;
  c += cool*(.14*angle*smoothstep(.64,.91,p.z));

  // As in robot.ts, the front view has a crescent, the profile an S-bend and the back
  // an unlit arch. Blend the curves as the camera moves, without extra transparent geometry.
  float front = -.68*(1.-n.x*n.x);
  float back = .57*smoothstep(0.,.80,-n.y);
  float bend = n.y - .29*angle;
  float profile = -.686 + .835*smoothstep(-.16,.42,-bend)+.48*smoothstep(.07,.81,-n.y);
  float seam = n.z - mix(n.y<0. ? back : front,profile,side);
  float bar = smoothstep(-.79,-.43,n.y);
  // On the steep part of the curve widen its vertical span to keep the same line thickness.
  float steep = 1.-smoothstep(.03,.27,abs(bend+.112));
  float width = mix(.073,.041+steep*.084,side)*bar;
  vec3 trim = suit*(.75+.26*nv) + vec3(.08,.08,.11)*smoothstep(.60,1.,abs(p.x));
  trim += white*(.18*pow(max(0.,dot(p,vec3(-.66,.52,-.54))),16.)+.115*pow(max(0.,dot(p,vec3(.66,.52,-.54))),16.));
  trim *= .92 + .08*smoothstep(-.13,0.,seam);
  float cheek = smoothstep(-.15,-.08,-n.y) * (1.-smoothstep(-.22,-.13,n.z+.5*n.y));
  trim = mix(trim,vec3(.045,.041,.061)+cool*.16*edge,angle*max(1.-cheek,1.-smoothstep(.125,.26,-seam)));
  c += cool*(.28+.25*p.z)*pow(edge,1.8)*angle;
  vec3 below = mix(trim,vec3(.015),smoothstep(-width-.024,-width-.015,seam)*bar);
  below = mix(below, mix(suit,white,.78), smoothstep(-width-.005,-width+.003,seam)*bar);
  c = mix(below,c,smoothstep(-.004,.004,seam));
  c += mix(suit,white,.55)*(.09+.21*angle)*bar*(1.-smoothstep(0.,.10+steep*.09,abs(seam)));
  float brow = p.z-.72+.21*uv.x*uv.x;
  c += angle*(1.-smoothstep(.0,.016,abs(brow)))*vec3(.19,.18,.23)*smoothstep(.29,.58,p.y);
  c += angle*cool*.46*smoothstep(.69,.86,p.z)*smoothstep(.0,.15,uv.x-.22)*smoothstep(.0,.10,.16-abs(uv.x+1.4*uv.y-1.52));
  // Narrow metallic lip and the dark seal sitting just inside it.
  c = mix(c,vec3(.009,.008,.012),(1.-smoothstep(.233,.265,nv)));
  vec3 rim = mix(suit,white,.23)*(.60+.38*p.z);
  return mix(c,rim,1.-smoothstep(.15,.22,nv));
}
void main() {
  vec3 n = normalize(N);
  vec3 v = normalize(V);
  vec2 dir = normalize(look.xy+vec2(0.,.0001));
  vec3 p = vec3(dot(n.xy,vec2(dir.y,-dir.x)),dot(n.xy,dir),n.z);
  float nv = clamp(dot(n,v),0.,1.);
  float edge = 1.-nv;
  float sun = max(0.,dot(p,vec3(-.48,.58,.66)));
  float fill = max(0.,dot(p,vec3(.76,.44,.47)));
  float rim = pow(edge,3.);
  float panel = pow(max(0.,dot(p,vec3(-.66,.708,.25))),20.);
  float stripe = pow(max(0.,dot(p,vec3(-.824,.566,.03))),40.);
  float edgeLight = pow(max(0.,dot(p,vec3(.915,.38,.13))),26.);
  float sky = smoothstep(.16,.63,p.z);
  vec3 sheen = vec3(1.,.97,1.)*(.205*panel+.18*pow(fill,24.)) + cool*(rim*.49+.082*sky);
  vec3 coat = suit*(.475+.51*sun+.275*fill+.085*p.z)+.60*sheen;
  coat += .24*white*pow(max(0.,dot(p,vec3(-.85,.405,.334))),42.);
  coat += .21*cool*pow(max(0.,dot(p,vec3(.86,.40,.315))),48.);
  coat += vec3(.065,.054,.065)*max(0.,p.y)+white*(.25*stripe+.19*edgeLight);
  vec3 c = coat;
  if (material > 3.5) {
    if (material<4.5) c=glass(n,p,nv,dir);
    else if (material<5.5) c=vec3(1.,.68,.12)*(.73+sun*.47)+sheen;
    else {
      vec2 inset = abs(vec2((abs(local.x)-.123)/.075,(local.y-.015)/.098));
      float toe = length(inset*inset);
      float panel = 1.-smoothstep(.96,1.,toe);
      c = vec3(.017,.016,.023)+vec3(.05,.047,.054)*sun+sheen*.43+white*(.084*stripe+.12*edgeLight);
      c += (vec3(.05,.048,.052)+sheen*.49)*panel;
      c *= .42+.58*smoothstep(.0,.12,abs(toe-1.));
      c += vec3(.105,.103,.11)*(1.-smoothstep(.01,.07,abs(toe-.87)))*sun;
    }
  } else if (material > 2.5) {
    c = mix(suit,white,.30)*(.75+.25*sun+.18*fill)+.5*sheen;
  } else if (material > .5) {
    bool hard = material > 1.5;
    c = vec3(.018,.017,.025)+vec3(.085,.084,.102)*(sun*.55+sky*.42+fill*.24);
    c += sheen*(hard ? .65 : .3);
    c += white*(.12*stripe+.15*edgeLight);
    c += white*.055*smoothstep(.25,.44,p.z);
    if (hard) {
      c += vec3(.016,.014,.019);
      c += vec3(.63,.61,.67)*pow(max(0.,dot(p,vec3(-.48,.43,.765))),28.);
    }
  }
  // Contact shadows at the collar, cuffs and belt.
  if (material < .5) {
    float height = local.z;
    float neck = smoothstep(.436,.494,height)*(1.-smoothstep(.05,.155,abs(local.x)));
    float belt = smoothstep(.25,.316,height)*(1.-smoothstep(.305,.323,height));
    float glove = smoothstep(.28,.329,height)*(1.-smoothstep(.317,.332,height));
    float shadow = abs(local.x) < .165 ? max(neck*.38,belt*.32) : glove*.42;
    float toe = (1.-smoothstep(.108,.149,height))*smoothstep(.07,.113,height);
    float wrist = (1.-smoothstep(.33,.36,height))*smoothstep(.326,.33,height);
    float knee = smoothstep(.187,.219,height)*(1.-smoothstep(.21,.23,height))*(1.-smoothstep(.05,.07,local.y));
    c *= 1.-shadow-.22*toe-.17*wrist-.19*knee;
    // Roll the highlights off the white panels without bleaching the other suit colours.
    vec3 bright = max(c-.875,vec3(0.));
    c = min(c,vec3(.875))+bright/(1.+bright*6.);
    c += vec3(.055,.052,.062)*smoothstep(.45,.72,p.z);
    c += white*.12*pow(max(0.,dot(p,vec3(-.45,.72,.53))),40.);

  }
  c = mix(c*ao,mist,haze);
  if (daylight >= 0.) c *= texture2D(lightmap,cell).rgb;
  gl_FragColor = vec4(c,1.);
}`;

/** Instance attributes are the only data sent per player per frame. On older WebGL implementations
 * a constant attribute per player can draw the exact same model without ANGLE_instanced_arrays. */
export class RobotModels {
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
  ) {
    const p = (this.program = gl.createProgram()!);
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || 'Robot shader');
      gl.attachShader(p, shader);
      gl.deleteShader(shader);
    }
    ['position', 'normal', 'part', 'origin', 'paint', 'motion'].forEach((name, i) => gl.bindAttribLocation(p, i, name));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'Robot model');
    for (const name of ['eye', 'axes', 'lens', 'mist', 'daylight', 'lightmap', 'lightScale']) this.uniforms[name] = gl.getUniformLocation(p, name);
    this.ext = gl.getExtension('ANGLE_instanced_arrays');
    const { vertices, indices } = robotMesh();
    this.count = indices.length;
    this.mesh = gl.createBuffer()!;
    this.instances = gl.createBuffer()!;
    this.elements = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh);
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.elements);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  }

  add(x: number, y: number, z: number, dx: number, dy: number, step: number | null, color: number, crown: boolean, reach = 0): void {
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
    a[i + 3] = step === null ? 0 : Math.sin(step);
    a[i + 4] = (color >> 16) / 255;
    a[i + 5] = ((color >> 8) & 255) / 255;
    a[i + 6] = (color & 255) / 255;
    a[i + 7] = +crown;
    a[i + 8] = dx;
    a[i + 9] = dy;
    a[i + 10] = reach;
    a[i + 11] = step === null ? 0 : Math.cos(step);
    this.used += 12;
  }

  draw(x: number, y: number, z: number, cos: number, sin: number, tilt: number, lens: number, aspect: number, mist: number, daylight: number): void {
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
    // Local +Y points towards the viewer in the front view, reversing the arena winding.
    gl.frontFace(gl.CW);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.mesh);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.elements);
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, STRIDE * 4, i * 12);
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
