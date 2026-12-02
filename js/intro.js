import * as THREE from './vendor/three.module.js';

/*
 * Silen Linux — First Light
 * Cinematic pulsar introduction. Rendered entirely with custom GLSL through
 * WebGL2 (Three.js core only) and disposed completely after the transition.
 */

const TAU = Math.PI * 2;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

const clamp01 = (v) => Math.min(1, Math.max(0, v));
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, v) => {
	const t = clamp01((v - a) / (b - a));
	return t * t * (3 - 2 * t);
};
const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

function integralSmoothstep(a, b, t) {
	if (t <= a) return 0;
	const u = Math.min(1, (t - a) / (b - a));
	return (u * u * u - 0.5 * u * u * u * u) * (b - a);
}

function detectQuality() {
	const coarse = window.matchMedia('(pointer: coarse)').matches;
	const narrow = window.innerWidth < 820;
	const cores = navigator.hardwareConcurrency || 6;
	const memory = navigator.deviceMemory || 8;
	if (coarse || narrow || cores <= 4 || memory <= 4) {
		if (cores <= 2 || memory <= 2) return 0;
		return 1;
	}
	return 2;
}

const QUALITY = {
	0: {
		pixelCap: 1.05e6,
		dprCap: 1.15,
		starSegments: 48,
		starOctaves: 3,
		beamOctaves: 2,
		msaa: 0,
		stars: 650,
		dust: 220,
		beamSparks: 130,
		beamStreaks: 42,
		beamClouds: 0,
		bloomQuarter: false,
	},
	1: {
		pixelCap: 1.85e6,
		dprCap: 1.35,
		starSegments: 72,
		starOctaves: 4,
		beamOctaves: 3,
		msaa: 2,
		stars: 1100,
		dust: 380,
		beamSparks: 240,
		beamStreaks: 70,
		beamClouds: 0,
		bloomQuarter: true,
	},
	2: {
		pixelCap: 3.05e6,
		dprCap: 1.75,
		starSegments: 112,
		starOctaves: 5,
		beamOctaves: 3,
		msaa: 4,
		stars: 1900,
		dust: 620,
		beamSparks: 380,
		beamStreaks: 105,
		beamClouds: 0,
		bloomQuarter: true,
	},
};

const NOISE = `
	float hash13(vec3 p3) {
		p3 = fract(p3 * 0.1031);
		p3 += dot(p3, p3.yzx + 33.33);
		return fract((p3.x + p3.y) * p3.z);
	}

	float vnoise(vec3 p) {
		vec3 i = floor(p);
		vec3 f = fract(p);
		f = f * f * (3.0 - 2.0 * f);
		float n000 = hash13(i);
		float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
		float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
		float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
		float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
		float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
		float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
		float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
		return mix(
			mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
			mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
			f.z
		);
	}

	float fbm(vec3 p) {
		float sum = 0.0;
		float amp = 0.5;
		vec3 shift = vec3(19.1, 33.4, 47.2);
		for (int i = 0; i < OCTAVES; i++) {
			sum += amp * vnoise(p);
			p = p * 2.02 + shift;
			amp *= 0.5;
		}
		return sum;
	}
`;

function buildStarFragment(octaves) {
	return `
		#define OCTAVES ${octaves}
		uniform float uTime;
		uniform float uIgnition;
		uniform vec3 uPoleAxis;
		uniform vec3 uCamPos;
		varying vec3 vObjPos;
		varying vec3 vWorldPos;
		varying vec3 vWorldNormal;

		${NOISE}

		void main() {
			vec3 n = normalize(vObjPos);
			float t = uTime;

			vec3 p = n * 3.1;
			float broad = fbm(p + vec3(0.0, t * 0.045, 0.0));

			vec2 warp = vec2(
				fbm(p * 1.65 + vec3(1.3, 2.1, 4.7)),
				fbm(p * 1.8 + vec3(7.4, 5.2, 1.9))
			);

			float fine = fbm(p * 5.8 + vec3(warp * 1.55, t * 0.075));
			float grain = vnoise(p * 27.0 + vec3(warp * 2.4, t * 0.18));
			float ridgeSource = fbm(p * 7.8 + warp.xyx * 1.7 + vec3(t * 0.035));
			float ridge = abs(ridgeSource * 2.0 - 1.0);
			float veins = 1.0 - smoothstep(0.0, 0.05, ridge);
			veins = pow(veins, 2.0);
			float veinMask = smoothstep(0.5, 0.82, fine * 0.5 + broad * 0.55);
			float hotVeins = veins * veinMask;
			float cells = smoothstep(0.55, 0.9, fine * 0.55 + broad * 0.45);
			float darkLanes = smoothstep(0.12, 0.4, ridge);

			vec3 abyss = vec3(0.0015, 0.004, 0.009);
			vec3 navy = vec3(0.009, 0.03, 0.068);
			vec3 steel = vec3(0.08, 0.22, 0.4);
			vec3 ice = vec3(0.45, 0.7, 0.93);
			vec3 white = vec3(1.08, 1.12, 1.2);

			vec3 col = mix(abyss, navy, 0.3 + 0.7 * smoothstep(0.12, 0.8, broad));
			col = mix(col, steel, cells * 0.34);
			col *= mix(0.5, 1.02, darkLanes);
			col += ice * hotVeins * 0.62;
			col += white * pow(hotVeins, 2.0) * 0.28;
			col *= 0.75 + 0.25 * grain;

			vec3 poleAxis = normalize(uPoleAxis);
			float axial = abs(dot(n, poleAxis));
			float polarGlow = pow(axial, 5.5);
			float poleCap = pow(axial, 30.0);
			float poleNoise = 0.55 + 0.65 * grain;
			col += steel * polarGlow * 0.2;
			col += ice * polarGlow * poleNoise * 0.28;
			col += white * poleCap * poleNoise * 1.35;

			vec3 V = normalize(uCamPos - vWorldPos);
			float ndv = clamp(dot(normalize(vWorldNormal), V), 0.0, 1.0);
			float limb = pow(ndv, 0.82);
			float rim = pow(1.0 - ndv, 3.4);
			col *= 0.045 + 1.04 * limb;
			col += ice * rim * 0.075;

			col *= uIgnition;
			gl_FragColor = vec4(col, 1.0);
		}
	`;
}

const STAR_VERTEX = `
	varying vec3 vObjPos;
	varying vec3 vWorldPos;
	varying vec3 vWorldNormal;

	void main() {
		vObjPos = position;
		vec4 world = modelMatrix * vec4(position, 1.0);
		vWorldPos = world.xyz;
		vWorldNormal = normalize(mat3(modelMatrix) * normal);
		gl_Position = projectionMatrix * viewMatrix * world;
	}
`;

const ATMO_VERTEX = STAR_VERTEX;

function buildAtmosphereFragment(octaves) {
	return `
		#define OCTAVES ${octaves}
		uniform float uTime;
		uniform float uOpacity;
		uniform vec3 uColor;
		uniform vec3 uCamPos;
		varying vec3 vWorldPos;
		varying vec3 vWorldNormal;

		${NOISE}

		void main() {
			vec3 V = normalize(uCamPos - vWorldPos);
			vec3 N = normalize(vWorldNormal);
			float fres = pow(1.0 - abs(dot(N, V)), 2.4);
			float n = fbm(N * 5.5 + vec3(0.0, uTime * 0.24, uTime * 0.08));
			float a = fres * uOpacity * (0.62 + 0.55 * n);
			a = clamp(a, 0.0, 1.0);
			gl_FragColor = vec4(uColor * a * 1.9, a);
		}
	`;
}

const GLOW_VERTEX = `
	varying vec2 vUv;
	void main() {
		vUv = uv;
		gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
	}
`;

const GLOW_FRAGMENT = `
	uniform float uTime;
	uniform float uOpacity;
	uniform vec3 uColor;
	varying vec2 vUv;

	float hash(vec2 p) {
		return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
	}

	float noise2(vec2 p) {
		vec2 i = floor(p);
		vec2 f = fract(p);
		f = f * f * (3.0 - 2.0 * f);
		return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
			mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
	}

	void main() {
		vec2 p = vUv * 2.0 - 1.0;
		float r = length(p);
		float ang = atan(p.y, p.x);
		float n = noise2(vec2(cos(ang) * 2.2, sin(ang) * 2.2) + vec2(uTime * 0.08, 0.0));
		float n2 = noise2(p * 4.0 + vec2(0.0, uTime * 0.16));
		float a = exp(-r * r * 3.2) * (0.7 + 0.5 * n + 0.15 * n2);
		a *= smoothstep(1.0, 0.55, r);
		a = clamp(a, 0.0, 1.0) * uOpacity;
		gl_FragColor = vec4(uColor * a * 2.2, a);
	}
`;

function buildBeamVertex() {
	return `
		uniform float uTime;
		uniform float uLength;
		uniform float uWidth;
		uniform float uBase;
		uniform float uExpand;
		uniform float uSeed;
		varying float vAlong;
		varying float vRadial;
		varying vec2 vUv;

		void main() {
			vUv = uv;
			float along = uv.y;
			float radial = uv.x * 2.0 - 1.0;

			float bulge = 1.0
				+ 0.2 * sin(along * 6.4 + uSeed * 10.0 - uTime * 0.65)
				+ 0.08 * sin(along * 15.0 - uTime * 1.4 + uSeed * 21.0);
			float taper = smoothstep(0.0, 0.38, along);
			float w = mix(uBase, uWidth, taper) * (1.0 + uExpand * along) * bulge;

			float bend = sin(along * 4.6 + uTime * 1.1 + uSeed * 6.28) * 0.16 * along * along
				+ sin(along * 11.0 - uTime * 1.9 + uSeed * 13.0) * 0.05 * along;

			vec3 pos = vec3(radial * w + bend, along * uLength, 0.0);
			vAlong = along;
			vRadial = radial;
			gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
		}
	`;
}

function buildBeamFragment(octaves) {
	return `
		#define OCTAVES ${octaves}
		uniform float uTime;
		uniform float uIntensity;
		uniform float uVis;
		uniform float uSeed;
		uniform float uSpeed;
		uniform float uTurb;
		uniform float uKnots;
		uniform float uEdge;
		uniform float uCore;
		uniform vec3 uInner;
		uniform vec3 uOuter;
		varying float vAlong;
		varying float vRadial;

		${NOISE}

		void main() {
			float r = abs(vRadial);

			vec3 q = vec3(vRadial * 4.0, vAlong * 14.0 - uTime * 2.4 * uSpeed, uSeed * 17.0 + uTime * 0.25);
			float n1 = fbm(q * 0.8);
			float n2 = fbm(q * 2.0 + vec3(3.2, -uTime * 0.9, 1.7));
			float n3 = vnoise(q * 4.0 + vec3(1.7, -uTime * 1.3, 4.1));

			float core = exp(-r * r * 12.0);
			float body = exp(-r * r * 2.2);
			float halo = exp(-r * r * 0.7);
			float radial = core * (0.15 + 0.9 * uCore) + body * 0.55 + halo * 0.18;
			radial *= smoothstep(1.0, 0.5, r);

			float head = smoothstep(0.0, 0.03, vAlong);
			float tail = 1.0 - smoothstep(0.4, 1.0, vAlong);
			float axial = head * pow(tail, 1.6);
			float baseBoost = exp(-vAlong * 4.2) * 0.6;

			float flow = 0.7 + 0.5 * n1 + 0.3 * n2;
			float turbulence = 0.6 + uTurb * (0.45 * n1 + 0.25 * n2);
			float knots = pow(0.5 + 0.5 * sin(vAlong * 12.0 - uTime * 3.4 + n1 * 6.0 + uSeed * 19.0), 2.0);
			float pulse = mix(0.7, 1.3, knots * uKnots + (1.0 - uKnots) * 0.35);
			float filaments = smoothstep(0.35, 0.75, n1 * 0.5 + n2 * 0.55);

			float intensity = radial * axial * flow * turbulence * pulse * (1.0 + baseBoost);
			intensity *= mix(0.65, 1.25, filaments * 0.3);
			intensity *= uIntensity * uVis;

			float colorCore = clamp(core * 0.9 + (1.0 - r) * 0.4 + uCore * 0.3, 0.0, 1.0);
			vec3 col = mix(uOuter, uInner, colorCore);
			col = mix(col, uInner, filaments * 0.25 * (0.35 + 0.65 * uCore));
			col += uInner * pow(filaments, 3.0) * 0.2 * uCore;
			gl_FragColor = vec4(col * intensity, 1.0);
		}
	`;
}

const BEAM_PARTICLE_VERTEX = `
	uniform float uTime;
	uniform float uLength;
	uniform float uVis;
	uniform float uPixelRatio;
	attribute float aSeed;
	attribute float aSpeed;
	attribute float aOffset;
	attribute float aSpread;
	attribute float aAngle;
	attribute float aEnd;

	varying float vFade;

	vec3 particlePos(float phase, float seed) {
		float dist = mix(0.55, uLength * 0.94, phase);
		float spread = aSpread * (0.18 + phase * 1.15) * (0.55 + 0.45 * sin(seed * 23.0));
		float ang = aAngle + phase * (0.35 + seed * 1.3);
		return vec3(cos(ang) * spread, dist, sin(ang) * spread);
	}

	void main() {
		float phase = fract(aOffset + uTime * aSpeed);
		float trail = 0.016 + aSeed * 0.055;
		float tailPhase = max(phase - trail, 0.0);
		vec3 head = particlePos(phase, aSeed);
		vec3 tail = particlePos(tailPhase, aSeed);
		vec3 pos = mix(head, tail, aEnd);

		vFade = uVis * smoothstep(0.0, 0.04, phase) * pow(1.0 - phase, 1.2) * (0.55 + 0.45 * aSeed);
		vec4 mv = modelViewMatrix * vec4(pos, 1.0);
		gl_PointSize = (1.4 + 4.2 * aSeed * aSeed) * uPixelRatio * clamp(12.0 / max(1.0, -mv.z), 0.55, 2.2);
		gl_Position = projectionMatrix * mv;
	}
`;

const BEAM_PARTICLE_FRAGMENT = `
	varying float vFade;
	void main() {
		vec2 p = gl_PointCoord - 0.5;
		float d = length(p);
		float a = smoothstep(0.5, 0.04, d) * vFade;
		if (a < 0.003) discard;
		gl_FragColor = vec4(vec3(0.7, 0.84, 1.0) * a * 2.0, 1.0);
	}
`;

const BEAM_STREAK_VERTEX = BEAM_PARTICLE_VERTEX.replace(
	'gl_PointSize = (1.4 + 4.2 * aSeed * aSeed) * uPixelRatio * clamp(12.0 / max(1.0, -mv.z), 0.55, 2.2);',
	''
);

const BEAM_STREAK_FRAGMENT = `
	varying float vFade;
	void main() {
		float a = vFade * 0.38;
		if (a < 0.003) discard;
		gl_FragColor = vec4(vec3(0.72, 0.86, 1.0) * a, 1.0);
	}
`;

const BEAM_CLOUD_VERTEX = `
	uniform float uTime;
	uniform float uLength;
	uniform float uVis;
	uniform float uPixelRatio;
	attribute float aSeed;
	attribute float aSpeed;
	attribute float aOffset;
	attribute float aSpread;
	attribute float aAngle;
	attribute float aSize;

	varying float vFade;
	varying float vSeed;

	void main() {
		float phase = fract(aOffset + uTime * aSpeed);
		float dist = mix(0.5, uLength * 0.92, phase);
		float spread = aSpread * (0.3 + phase * 1.18);
		float ang = aAngle + phase * (0.2 + aSeed * 1.1);
		vec3 pos = vec3(cos(ang) * spread, dist, sin(ang) * spread);

		vFade = uVis
			* smoothstep(0.0, 0.08, phase)
			* (1.0 - smoothstep(0.55, 1.0, phase))
			* (0.55 + 0.45 * sin(aSeed * 31.0 + uTime * 0.7));
		vSeed = aSeed;

		vec4 mv = modelViewMatrix * vec4(pos, 1.0);
		gl_PointSize = min(aSize * uPixelRatio * (1000.0 / max(1.0, -mv.z)), 220.0 * uPixelRatio);
		gl_Position = projectionMatrix * mv;
	}
`;

function buildBeamCloudFragment(octaves) {
	return `
		#define OCTAVES ${octaves}
		uniform float uTime;
		varying float vFade;
		varying float vSeed;

		${NOISE}

		void main() {
			vec2 p = gl_PointCoord * 2.0 - 1.0;
			float r = length(p);
			if (r > 1.0) discard;

			float n = fbm(vec3(p * 2.2 + vSeed * 4.0, vSeed * 17.0 + uTime * 0.14));
			float n2 = fbm(vec3(p * 4.7 + vSeed * 8.0, vSeed * 23.0 - uTime * 0.22));
			float density = n * 0.65 + n2 * 0.35;
			float edge = smoothstep(1.02, 0.2, r + (n - 0.5) * 0.8);
			float holes = smoothstep(0.36, 0.62, density + (1.0 - r) * 0.16);
			float a = edge * holes * vFade * (0.4 + 0.6 * n2);
			if (a < 0.002) discard;

			vec3 col = mix(vec3(0.04, 0.09, 0.2), vec3(0.5, 0.7, 0.95), pow(1.0 - r, 1.2));
			gl_FragColor = vec4(col * a * 0.5, 1.0);
		}
	`;
}

const STARFIELD_VERTEX = `
	uniform float uTime;
	uniform float uVis;
	uniform float uPixelRatio;
	attribute float aSize;
	attribute float aBrightness;
	attribute float aPhase;
	attribute float aTint;
	varying vec3 vColor;
	varying float vAlpha;

	void main() {
		vec4 mv = modelViewMatrix * vec4(position, 1.0);
		gl_Position = projectionMatrix * mv;
		float twinkle = 0.82 + 0.18 * sin(uTime * (0.25 + aPhase * 0.5) + aPhase * 31.0);
		float size = aSize * uPixelRatio * clamp(180.0 / max(1.0, -mv.z), 0.35, 2.6);
		gl_PointSize = max(1.0, size);
		vec3 cool = vec3(0.62, 0.76, 1.0);
		vec3 warm = vec3(1.0, 0.96, 0.9);
		vColor = mix(cool, warm, aTint) * aBrightness * twinkle;
		vAlpha = uVis * (0.35 + 0.65 * aBrightness);
	}
`;

const STARFIELD_FRAGMENT = `
	varying vec3 vColor;
	varying float vAlpha;
	void main() {
		float d = length(gl_PointCoord - 0.5);
		float a = smoothstep(0.5, 0.08, d);
		a *= vAlpha;
		if (a < 0.004) discard;
		gl_FragColor = vec4(vColor * a, a);
	}
`;

const DUST_VERTEX = `
	uniform float uTime;
	uniform float uStreak;
	uniform float uVis;
	uniform vec3 uForward;
	attribute float aSeed;
	attribute float aEnd;
	varying float vFade;

	void main() {
		vec3 p = position;
		p += vec3(
			sin(uTime * 0.12 + aSeed * 19.0),
			cos(uTime * 0.1 + aSeed * 31.0),
			sin(uTime * 0.14 + aSeed * 47.0)
		) * 0.05;
		float streak = uStreak * (0.35 + aSeed * 1.65);
		p += uForward * streak * aEnd;
		vFade = mix(0.7, 0.02, aEnd) * (0.3 + 0.7 * aSeed) * uVis;
		gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
	}
`;

const DUST_FRAGMENT = `
	varying float vFade;
	void main() {
		float a = vFade;
		if (a < 0.004) discard;
		gl_FragColor = vec4(vec3(0.58, 0.72, 0.95) * a, a);
	}
`;

const FS_VERTEX = `
	varying vec2 vUv;
	void main() {
		vUv = uv;
		gl_Position = vec4(position.xy, 0.0, 1.0);
	}
`;

const BRIGHT_FRAGMENT = `
	uniform sampler2D tDiffuse;
	uniform float uThreshold;
	uniform float uKnee;
	varying vec2 vUv;

	void main() {
		vec3 color = texture2D(tDiffuse, vUv).rgb;
		float brightness = max(color.r, max(color.g, color.b));
		float soft = clamp(brightness - uThreshold + uKnee, 0.0, 2.0 * uKnee);
		soft = soft * soft / (4.0 * uKnee + 0.0001);
		float contribution = max(soft, brightness - uThreshold) / max(brightness, 0.0001);
		gl_FragColor = vec4(color * contribution, 1.0);
	}
`;

const BLUR_FRAGMENT = `
	uniform sampler2D tDiffuse;
	uniform vec2 uTexel;
	uniform vec2 uDir;
	varying vec2 vUv;

	void main() {
		vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
		c += (texture2D(tDiffuse, vUv + uDir * uTexel * 1.3846).rgb
			+ texture2D(tDiffuse, vUv - uDir * uTexel * 1.3846).rgb) * 0.316216;
		c += (texture2D(tDiffuse, vUv + uDir * uTexel * 3.2308).rgb
			+ texture2D(tDiffuse, vUv - uDir * uTexel * 3.2308).rgb) * 0.070270;
		gl_FragColor = vec4(c, 1.0);
	}
`;

const COMPOSITE_FRAGMENT = `
	uniform sampler2D tScene;
	uniform sampler2D tBloom;
	uniform sampler2D tBloomWide;
	uniform float uBloomStrength;
	uniform float uFade;
	uniform float uWash;
	uniform float uTime;
	uniform float uSaturation;
	varying vec2 vUv;

	vec3 aces(vec3 x) {
		return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
	}

	float hash(vec2 p) {
		return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
	}

	void main() {
		vec3 sceneCol = texture2D(tScene, vUv).rgb;
		vec3 bloom = texture2D(tBloom, vUv).rgb * 0.62;
		bloom += texture2D(tBloomWide, vUv).rgb * 0.75;
		vec3 col = sceneCol + bloom * uBloomStrength;

		col += vec3(0.5, 0.63, 0.78) * uWash;
		col *= uFade;

		col = aces(col * 1.18);

		float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
		col = mix(vec3(lum), col, uSaturation);

		vec2 q = (vUv - 0.5) * vec2(1.08, 1.0);
		float vig = smoothstep(0.82, 0.24, length(q));
		col *= mix(0.66, 1.0, vig);

		col = pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2));
		col += (hash(gl_FragCoord.xy + fract(uTime) * 17.0) - 0.5) / 255.0;

		gl_FragColor = vec4(col, 1.0);
	}
`;

function createFullscreenPipeline(renderer, canHalfFloat) {
	const scene = new THREE.Scene();
	const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
	const geometry = new THREE.PlaneGeometry(2, 2);
	const mesh = new THREE.Mesh(geometry, null);
	mesh.frustumCulled = false;
	scene.add(mesh);

	const type = canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;

	function makeMaterial(fragmentShader, uniforms) {
		return new THREE.ShaderMaterial({
			uniforms,
			vertexShader: FS_VERTEX,
			fragmentShader,
			depthTest: false,
			depthWrite: false,
			transparent: false,
		});
	}

	const bright = makeMaterial(BRIGHT_FRAGMENT, {
		tDiffuse: { value: null },
		uThreshold: { value: canHalfFloat ? 1.0 : 0.72 },
		uKnee: { value: 0.55 },
	});
	const blur = makeMaterial(BLUR_FRAGMENT, {
		tDiffuse: { value: null },
		uTexel: { value: new THREE.Vector2(1, 1) },
		uDir: { value: new THREE.Vector2(1, 0) },
	});
	const composite = makeMaterial(COMPOSITE_FRAGMENT, {
		tScene: { value: null },
		tBloom: { value: null },
		tBloomWide: { value: null },
		uBloomStrength: { value: 0.8 },
		uFade: { value: 0 },
		uWash: { value: 0 },
		uTime: { value: 0 },
		uSaturation: { value: 1.06 },
	});

	function pass(material, target) {
		mesh.material = material;
		renderer.setRenderTarget(target);
		renderer.render(scene, camera);
	}

	function dispose() {
		geometry.dispose();
		bright.dispose();
		blur.dispose();
		composite.dispose();
	}

	return { bright, blur, composite, pass, type, dispose };
}

function makeRenderTarget(width, height, type, samples) {
	return new THREE.WebGLRenderTarget(width, height, {
		type,
		format: THREE.RGBAFormat,
		minFilter: THREE.LinearFilter,
		magFilter: THREE.LinearFilter,
		depthBuffer: true,
		stencilBuffer: false,
		samples,
	});
}

function randomUnitVector(out) {
	const u = Math.random() * 2 - 1;
	const theta = Math.random() * TAU;
	const s = Math.sqrt(1 - u * u);
	out.set(s * Math.cos(theta), u, s * Math.sin(theta));
	return out;
}

function createStarfield(quality, mobile) {
	const count = quality.stars;
	const positions = new Float32Array(count * 3);
	const sizes = new Float32Array(count);
	const brightness = new Float32Array(count);
	const phase = new Float32Array(count);
	const tint = new Float32Array(count);
	const v = new THREE.Vector3();

	for (let i = 0; i < count; i++) {
		const inBand = i > count * 0.68;
		if (inBand) {
			randomUnitVector(v);
			v.y *= 0.22 + Math.random() * 0.22;
			v.normalize();
		} else {
			randomUnitVector(v);
		}
		const radius = 30 + Math.pow(Math.random(), 0.65) * 135;
		positions[i * 3] = v.x * radius;
		positions[i * 3 + 1] = v.y * radius;
		positions[i * 3 + 2] = v.z * radius;

		const bright = Math.pow(Math.random(), 2.8);
		sizes[i] = 0.55 + bright * (mobile ? 2.2 : 3.2);
		brightness[i] = 0.18 + bright * 1.55;
		phase[i] = Math.random();
		tint[i] = Math.random() * Math.random();
	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
	geometry.setAttribute('aBrightness', new THREE.BufferAttribute(brightness, 1));
	geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
	geometry.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));

	const material = new THREE.ShaderMaterial({
		uniforms: {
			uTime: { value: 0 },
			uVis: { value: 0 },
			uPixelRatio: { value: 1 },
		},
		vertexShader: STARFIELD_VERTEX,
		fragmentShader: STARFIELD_FRAGMENT,
		transparent: true,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: true,
	});

	const points = new THREE.Points(geometry, material);
	points.frustumCulled = false;
	points.renderOrder = -2;
	return points;
}

function createDust(quality) {
	const count = quality.dust;
	const positions = new Float32Array(count * 2 * 3);
	const seeds = new Float32Array(count * 2);
	const ends = new Float32Array(count * 2);
	const v = new THREE.Vector3();

	for (let i = 0; i < count; i++) {
		randomUnitVector(v);
		const radius = 2.4 + Math.pow(Math.random(), 0.8) * 26;
		const x = v.x * radius;
		const y = v.y * radius;
		const z = v.z * radius;
		for (let e = 0; e < 2; e++) {
			const o = (i * 2 + e) * 3;
			positions[o] = x;
			positions[o + 1] = y;
			positions[o + 2] = z;
			seeds[i * 2 + e] = Math.random();
			ends[i * 2 + e] = e;
		}
	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
	geometry.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));

	const material = new THREE.ShaderMaterial({
		uniforms: {
			uTime: { value: 0 },
			uStreak: { value: 0.02 },
			uVis: { value: 0 },
			uForward: { value: new THREE.Vector3(0, 0, -1) },
		},
		vertexShader: DUST_VERTEX,
		fragmentShader: DUST_FRAGMENT,
		transparent: true,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: true,
	});

	const lines = new THREE.LineSegments(geometry, material);
	lines.frustumCulled = false;
	return lines;
}

function createBeamParticles(quality, isLine) {
	const count = isLine ? quality.beamStreaks : quality.beamSparks;
	const perVertex = isLine ? 2 : 1;
	const total = count * perVertex;

	const positions = new Float32Array(total * 3);
	const seeds = new Float32Array(total);
	const speeds = new Float32Array(total);
	const offsets = new Float32Array(total);
	const spreads = new Float32Array(total);
	const angles = new Float32Array(total);
	const ends = new Float32Array(total);

	for (let i = 0; i < count; i++) {
		const seed = Math.random();
		const speed = 0.16 + Math.pow(Math.random(), 1.5) * 0.52;
		const offset = Math.random();
		const spread = 0.08 + Math.pow(Math.random(), 1.7) * (isLine ? 1.55 : 1.15);
		const angle = Math.random() * TAU;
		for (let e = 0; e < perVertex; e++) {
			const idx = i * perVertex + e;
			seeds[idx] = seed;
			speeds[idx] = speed;
			offsets[idx] = offset;
			spreads[idx] = spread;
			angles[idx] = angle;
			ends[idx] = e;
		}
	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
	geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
	geometry.setAttribute('aOffset', new THREE.BufferAttribute(offsets, 1));
	geometry.setAttribute('aSpread', new THREE.BufferAttribute(spreads, 1));
	geometry.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
	geometry.setAttribute('aEnd', new THREE.BufferAttribute(ends, 1));

	const material = new THREE.ShaderMaterial({
		uniforms: {
			uTime: { value: 0 },
			uLength: { value: 33 },
			uVis: { value: 0 },
			uPixelRatio: { value: 1 },
		},
		vertexShader: isLine ? BEAM_STREAK_VERTEX : BEAM_PARTICLE_VERTEX,
		fragmentShader: isLine ? BEAM_STREAK_FRAGMENT : BEAM_PARTICLE_FRAGMENT,
		transparent: true,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: true,
	});

	const object = isLine ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material);
	object.frustumCulled = false;
	return object;
}

function createBeamClouds(quality, octaves) {
	const count = quality.beamClouds;
	const positions = new Float32Array(count * 3);
	const seeds = new Float32Array(count);
	const speeds = new Float32Array(count);
	const offsets = new Float32Array(count);
	const spreads = new Float32Array(count);
	const angles = new Float32Array(count);
	const sizes = new Float32Array(count);

	for (let i = 0; i < count; i++) {
		seeds[i] = Math.random();
		speeds[i] = 0.045 + Math.random() * 0.15;
		offsets[i] = Math.random();
		spreads[i] = 0.35 + Math.pow(Math.random(), 1.25) * 2.6;
		angles[i] = Math.random() * TAU;
		sizes[i] = 0.3 + Math.pow(Math.random(), 1.3) * 1.25;
	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
	geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
	geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
	geometry.setAttribute('aOffset', new THREE.BufferAttribute(offsets, 1));
	geometry.setAttribute('aSpread', new THREE.BufferAttribute(spreads, 1));
	geometry.setAttribute('aAngle', new THREE.BufferAttribute(angles, 1));
	geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));

	const material = new THREE.ShaderMaterial({
		uniforms: {
			uTime: { value: 0 },
			uLength: { value: 33 },
			uVis: { value: 0 },
			uPixelRatio: { value: 1 },
		},
		vertexShader: BEAM_CLOUD_VERTEX,
		fragmentShader: buildBeamCloudFragment(octaves),
		transparent: true,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: true,
	});

	const object = new THREE.Points(geometry, material);
	object.frustumCulled = false;
	object.renderOrder = 2;
	return object;
}

function createBeamLayer(octaves, config) {
	const geometry = new THREE.PlaneGeometry(1, 1, 1, config.segments || 48);
	geometry.translate(0, 0.5, 0);

	const material = new THREE.ShaderMaterial({
		uniforms: {
			uTime: { value: 0 },
			uLength: { value: config.length },
			uWidth: { value: config.width },
			uBase: { value: Math.min(0.18, Math.max(0.025, config.width * 0.055)) },
			uExpand: { value: config.expand },
			uSeed: { value: config.seed },
			uSpeed: { value: config.speed },
			uIntensity: { value: config.intensity },
			uTurb: { value: config.turbulence },
			uKnots: { value: config.knots },
			uEdge: { value: config.edge },
			uCore: { value: config.core },
			uVis: { value: 0 },
			uInner: { value: new THREE.Color(config.inner) },
			uOuter: { value: new THREE.Color(config.outer) },
		},
		vertexShader: buildBeamVertex(),
		fragmentShader: buildBeamFragment(octaves),
		transparent: true,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: true,
		side: THREE.DoubleSide,
	});

	const mesh = new THREE.Mesh(geometry, material);
	mesh.frustumCulled = false;
	mesh.renderOrder = 3;
	return mesh;
}

function beamLayerConfigs(quality) {
	const base = [
		{
			width: 0.18,
			expand: 1.05,
			length: 31,
			intensity: 0.95,
			inner: 0xf4faff,
			outer: 0xb8d6f0,
			roll: 0,
			seed: 0.12,
			speed: 1.15,
			turbulence: 0.2,
			knots: 0.7,
			edge: 0.35,
			core: 1.0,
			segments: 64,
		},
		{
			width: 0.38,
			expand: 1.35,
			length: 32,
			intensity: 0.78,
			inner: 0xd9ebff,
			outer: 0x7fa6c9,
			roll: 0.06,
			seed: 0.47,
			speed: 1.0,
			turbulence: 0.65,
			knots: 0.95,
			edge: 0.8,
			core: 0.68,
			segments: 56,
		},
		{
			width: 0.9,
			expand: 1.9,
			length: 33,
			intensity: 0.86,
			inner: 0xc3def3,
			outer: 0x3f6484,
			roll: 0.14,
			seed: 0.83,
			speed: 0.88,
			turbulence: 1.0,
			knots: 1.0,
			edge: 1.0,
			core: 0.32,
			segments: 48,
		},
		{
			width: 1.1,
			expand: 2.0,
			length: 33.5,
			intensity: 0.7,
			inner: 0xaccdea,
			outer: 0x2f5372,
			roll: -0.19,
			seed: 0.29,
			speed: 0.8,
			turbulence: 0.95,
			knots: 0.92,
			edge: 1.0,
			core: 0.24,
			segments: 44,
		},
		{
			width: 2.0,
			expand: 2.5,
			length: 36,
			intensity: 0.6,
			inner: 0x93b6d6,
			outer: 0x1d3a52,
			roll: 0.27,
			seed: 0.61,
			speed: 0.72,
			turbulence: 0.8,
			knots: 0.7,
			edge: 1.0,
			core: 0.0,
			segments: 38,
		},
		{
			width: 4.0,
			expand: 2.9,
			length: 40,
			intensity: 0.3,
			inner: 0x7d9cba,
			outer: 0x294b68,
			roll: -0.36,
			seed: 0.95,
			speed: 0.6,
			turbulence: 0.6,
			knots: 0.45,
			edge: 1.0,
			core: 0.0,
			segments: 32,
		},
	];
	if (quality <= 0) {
		return base.filter((_, i) => i !== 3 && i !== 5);
	}
	return base;
}

export function playPulsarIntro(canvas, options = {}) {
	const opts = Object.assign(
		{
			onTransition() {},
			onComplete() {},
			onContextLost() {},
			freezeTime: null,
		},
		options
	);

	const mobile = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 820;
	const qualityTier = detectQuality();
	const quality = QUALITY[qualityTier];

	let renderer;
	try {
		renderer = new THREE.WebGLRenderer({
			canvas,
			antialias: false,
			alpha: false,
			powerPreference: 'high-performance',
			stencil: false,
			depth: true,
		});
	} catch (error) {
		opts.onContextLost();
		return { skip() {}, dispose() {} };
	}

	const canHalfFloat = !!(
		renderer.getContext().getExtension('EXT_color_buffer_float') ||
		renderer.getContext().getExtension('EXT_color_buffer_half_float')
	);

	renderer.setClearColor(0x000000, 1);
	renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
	renderer.autoClear = false;

	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(mobile ? 64 : 55, window.innerWidth / window.innerHeight, 0.05, 400);

	const spinGroup = new THREE.Group();
	scene.add(spinGroup);

	const star = new THREE.Mesh(
		new THREE.SphereGeometry(1, quality.starSegments, Math.max(32, quality.starSegments >> 1)),
		new THREE.ShaderMaterial({
			uniforms: {
				uTime: { value: 0 },
				uIgnition: { value: 0 },
				uPoleAxis: { value: new THREE.Vector3(0, 0.62, 0.78) },
				uCamPos: { value: new THREE.Vector3() },
			},
			vertexShader: STAR_VERTEX,
			fragmentShader: buildStarFragment(quality.starOctaves),
			depthWrite: true,
			depthTest: true,
		})
	);
	star.renderOrder = 0;
	spinGroup.add(star);

	const atmosphereLayers = [];
	[
		{ radius: 1.045, opacity: 0.55, color: 0x9fc3e6 },
		{ radius: 1.13, opacity: 0.24, color: 0x6f95b8 },
		{ radius: 1.32, opacity: 0.09, color: 0x44627f },
	].forEach((layer) => {
		const mesh = new THREE.Mesh(
			new THREE.SphereGeometry(layer.radius, Math.max(48, quality.starSegments >> 1), Math.max(32, quality.starSegments >> 2)),
			new THREE.ShaderMaterial({
				uniforms: {
					uTime: { value: 0 },
					uOpacity: { value: 0 },
					uColor: { value: new THREE.Color(layer.color) },
					uCamPos: { value: new THREE.Vector3() },
				},
				vertexShader: ATMO_VERTEX,
				fragmentShader: buildAtmosphereFragment(quality.beamOctaves),
				transparent: true,
				blending: THREE.AdditiveBlending,
				depthWrite: false,
				depthTest: true,
				side: THREE.FrontSide,
			})
		);
		mesh.renderOrder = 1;
		mesh.userData.baseOpacity = layer.opacity;
		spinGroup.add(mesh);
		atmosphereLayers.push(mesh);
	});

	const glowMaterial = new THREE.ShaderMaterial({
		uniforms: {
			uTime: { value: 0 },
			uOpacity: { value: 0 },
			uColor: { value: new THREE.Color(0x6f95b8) },
		},
		vertexShader: GLOW_VERTEX,
		fragmentShader: GLOW_FRAGMENT,
		transparent: true,
		blending: THREE.AdditiveBlending,
		depthWrite: false,
		depthTest: false,
	});
	const glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glowMaterial);
	glow.frustumCulled = false;
	glow.renderOrder = 2;
	scene.add(glow);

	const magneticGroup = new THREE.Group();
	magneticGroup.rotation.x = 0.9;
	spinGroup.add(magneticGroup);

	const beamContainers = [];
	const positive = new THREE.Group();
	const negative = new THREE.Group();
	negative.rotation.z = Math.PI;
	magneticGroup.add(positive, negative);
	beamContainers.push(positive, negative);

	const beamLayers = [];
	const layerConfigs = beamLayerConfigs(qualityTier);
	layerConfigs.forEach((config, i) => {
		const positiveMesh = createBeamLayer(quality.beamOctaves, { ...config, seed: config.seed + i * 0.031 });
		const negativeMesh = createBeamLayer(quality.beamOctaves, { ...config, seed: config.seed + 0.5 + i * 0.037 });
		positiveMesh.userData.roll = config.roll;
		negativeMesh.userData.roll = -config.roll;
		positive.add(positiveMesh);
		negative.add(negativeMesh);
		beamLayers.push(positiveMesh, negativeMesh);
	});

	const poleGlows = [];
	[1, -1].forEach((sign) => {
		const material = new THREE.ShaderMaterial({
			uniforms: {
				uTime: { value: 0 },
				uOpacity: { value: 0 },
				uColor: { value: new THREE.Color(0xdcecff) },
			},
			vertexShader: GLOW_VERTEX,
			fragmentShader: GLOW_FRAGMENT,
			transparent: true,
			blending: THREE.AdditiveBlending,
			depthWrite: false,
			depthTest: false,
		});
		const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
		mesh.frustumCulled = false;
		mesh.renderOrder = 4;
		scene.add(mesh);
		const holder = new THREE.Object3D();
		holder.position.y = sign * 0.94;
		magneticGroup.add(holder);
		poleGlows.push({ holder, mesh, material });
	});

	const beamParticles = [];
	[positive, negative].forEach((container) => {
		const clouds = createBeamClouds(quality, quality.beamOctaves);
		const sparks = createBeamParticles(quality, false);
		const streaks = createBeamParticles(quality, true);
		sparks.renderOrder = 5;
		streaks.renderOrder = 4;
		container.add(clouds, sparks, streaks);
		beamParticles.push(clouds, sparks, streaks);
	});

	const starfield = createStarfield(quality, mobile);
	scene.add(starfield);

	const dust = createDust(quality);
	scene.add(dust);

	const pipeline = createFullscreenPipeline(renderer, canHalfFloat);
	const sceneRT = makeRenderTarget(2, 2, pipeline.type, quality.msaa);
	const bloomRT = makeRenderTarget(2, 2, pipeline.type, 0);
	const bloomTemp = makeRenderTarget(2, 2, pipeline.type, 0);
	const bloomWide = makeRenderTarget(2, 2, pipeline.type, 0);
	const bloomWideTemp = makeRenderTarget(2, 2, pipeline.type, 0);

	let cssWidth = window.innerWidth;
	let cssHeight = window.innerHeight;
	let renderScale = computeRenderScale();
	let disposed = false;
	let started = false;
	let transitioned = false;
	let completed = false;
	let skipTimer = 0;
	let startTime = 0;
	let lastTime = 0;
	let lowFpsWindows = 0;
	let fpsSamples = 0;
	let fpsAccum = 0;
	let previousFrameTime = 0;
	let dustStreak = 0.02;
	let frameHandle = 0;
	const freeze = typeof opts.freezeTime === 'number' ? Math.max(0, opts.freezeTime) : null;

	const tempVector = new THREE.Vector3();
	const tempVector2 = new THREE.Vector3();
	const tempQuaternion = new THREE.Quaternion();
	const camLocal = new THREE.Vector3();
	const poleWorld = new THREE.Vector3();

	function computeRenderScale() {
		const pixelBudget = quality.pixelCap;
		const ideal = Math.sqrt(pixelBudget / Math.max(1, cssWidth * cssHeight));
		let scale = Math.min(window.devicePixelRatio || 1, quality.dprCap, ideal);
		scale = Math.max(0.62, scale);
		if (window.innerHeight > 2200) scale = Math.min(scale, 0.85);
		return scale;
	}

	function resizeTargets() {
		const bufferWidth = Math.max(2, Math.floor(cssWidth * renderScale));
		const bufferHeight = Math.max(2, Math.floor(cssHeight * renderScale));
		renderer.setPixelRatio(renderScale);
		renderer.setSize(cssWidth, cssHeight, false);

		sceneRT.setSize(bufferWidth, bufferHeight);
		const halfWidth = Math.max(2, Math.floor(bufferWidth * 0.5));
		const halfHeight = Math.max(2, Math.floor(bufferHeight * 0.5));
		bloomRT.setSize(halfWidth, halfHeight);
		bloomTemp.setSize(halfWidth, halfHeight);
		bloomWide.setSize(Math.max(2, Math.floor(halfWidth * 0.5)), Math.max(2, Math.floor(halfHeight * 0.5)));
		bloomWideTemp.setSize(bloomWide.width, bloomWide.height);

		pipeline.blur.uniforms.uTexel.value.set(1 / halfWidth, 1 / halfHeight);
		starfield.material.uniforms.uPixelRatio.value = renderScale;
		beamParticles.forEach((p) => {
			p.material.uniforms.uPixelRatio.value = renderScale;
		});
	}

	function onResize() {
		cssWidth = window.innerWidth;
		cssHeight = window.innerHeight;
		camera.aspect = cssWidth / cssHeight;
		camera.updateProjectionMatrix();
		renderScale = Math.min(computeRenderScale(), renderScale * 1.2);
		resizeTargets();
	}

	canvas.addEventListener('webglcontextlost', handleContextLost, false);
	window.addEventListener('resize', onResize, { passive: true });

	function handleContextLost(event) {
		event.preventDefault();
		opts.onContextLost();
		destroy();
	}

	resizeTargets();

	camera.position.set(0, 2.9, 11.2);
	camera.lookAt(0, 0, 0);

	function spinAngleAt(t) {
		return (
			-1.0 +
			0.5 * t +
			4.2 * integralSmoothstep(0.3, 2.9, t) +
			3.2 * integralSmoothstep(2.9, 4.6, t)
		);
	}

	function updateCamera(t) {
		const cruise = clamp01((t - 0.0) / 3.15);
		let distance = 13.1 - 4.1 * easeInOutSine(cruise);
		const dive = clamp01((t - 3.1) / 1.25);
		const diveEase = Math.pow(smoothstep(0, 1, dive), 2.15);
		distance = mix(distance, 1.16, diveEase);

		const azimuth = 0.62 + 0.13 * t + 0.2 * Math.sin(t * 0.52 + 0.35);
		const elevation = 0.22 + 0.045 * Math.sin(t * 0.61 + 0.4) - 0.03 * diveEase;
		const cosE = Math.cos(elevation);
		camera.position.set(
			Math.cos(azimuth) * cosE * distance,
			Math.sin(elevation) * distance,
			Math.sin(azimuth) * cosE * distance
		);

		const lookX = Math.sin(t * 0.5) * 0.035 * diveEase;
		const lookY = Math.cos(t * 0.43) * 0.025 * diveEase;
		camera.lookAt(lookX, lookY, 0);
		camera.rotateZ(0.035 * smoothstep(2.8, 4.3, t) * Math.sin(t * 1.1) + 0.02 * diveEase);

		tempVector.copy(camera.position).normalize().negate();
		dust.material.uniforms.uForward.value.copy(tempVector);
		dustStreak = smoothstep(3.1, 4.25, t) * (1.0 + smoothstep(3.6, 4.3, t) * 0.7);
		dust.material.uniforms.uStreak.value = 0.02 + dustStreak * 1.55;
	}

	function updatePulsar(t) {
		const angle = spinAngleAt(t);
		const wobble = 0.018 * Math.sin(t * 0.85);
		const wobbleAxis = tempVector.set(Math.sin(t * 0.37), 0, Math.cos(t * 0.43)).normalize();
		const wobbleQ = new THREE.Quaternion().setFromAxisAngle(wobbleAxis, wobble);
		const spinQ = new THREE.Quaternion().setFromAxisAngle(Y_AXIS, angle);
		spinGroup.quaternion.copy(wobbleQ).multiply(spinQ);

		const precession = 0.035 * Math.sin(t * 0.9 + 0.3);
		magneticGroup.rotation.set(0.9 + precession, 0, 0.045 * Math.sin(t * 0.63));
		const pole = tempVector2.set(0, 1, 0).applyQuaternion(magneticGroup.quaternion);
		star.material.uniforms.uPoleAxis.value.copy(pole);

		const beamFade = smoothstep(0.5, 1.5, t);
		const pulse = 0.92 + 0.08 * Math.sin(t * 5.2);
		const intensityScale = beamFade * pulse;

		beamLayers.forEach((mesh) => {
			mesh.material.uniforms.uTime.value = t;
			mesh.material.uniforms.uVis.value = intensityScale;
		});
		beamParticles.forEach((object) => {
			object.material.uniforms.uTime.value = t;
			object.material.uniforms.uVis.value = smoothstep(0.7, 1.65, t);
		});

		const cameraLocalByContainer = beamContainers.map((container) => {
			container.updateWorldMatrix(true, false);
			camLocal.copy(camera.position);
			container.worldToLocal(camLocal);
			return Math.atan2(camLocal.x, camLocal.z);
		});

		beamContainers.forEach((container, index) => {
			const targetYaw = cameraLocalByContainer[index];
			const smoothing = 1 - Math.exp(-12 * Math.max(0.001, lastFrameDelta));
			container.children.forEach((mesh) => {
				if (!mesh.isMesh || !mesh.material.uniforms.uLength) return;
				if (mesh.userData.faceYaw === undefined) mesh.userData.faceYaw = targetYaw;
				const current = mesh.userData.faceYaw;
				let delta = targetYaw - current;
				while (delta > Math.PI) delta -= TAU;
				while (delta < -Math.PI) delta += TAU;
				mesh.userData.faceYaw = current + delta * smoothing;
				const roll = mesh.userData.roll || 0;
				mesh.rotation.y = mesh.userData.faceYaw + roll;
			});
		});

		atmosphereLayers.forEach((mesh, i) => {
			mesh.material.uniforms.uTime.value = t;
			mesh.material.uniforms.uOpacity.value =
				mesh.userData.baseOpacity * smoothstep(0.05, 0.9, t) * (1.0 + smoothstep(3.2, 4.4, t) * 0.5);
		});

		star.material.uniforms.uTime.value = t;
		star.material.uniforms.uIgnition.value = smoothstep(0.06, 0.85, t);
		star.material.uniforms.uCamPos.value.copy(camera.position);
		atmosphereLayers.forEach((mesh) => mesh.material.uniforms.uCamPos.value.copy(camera.position));

		glowMaterial.uniforms.uTime.value = t;
		glowMaterial.uniforms.uOpacity.value =
			(smoothstep(0.08, 0.85, t) * 0.4 + smoothstep(3.35, 4.4, t) * 0.3) * (1.0 - smoothstep(4.45, 4.75, t) * 0.4);
		glow.quaternion.copy(camera.quaternion);
		const glowScale = 4.4 + smoothstep(2.8, 4.3, t) * 2.8;
		glow.scale.set(glowScale, glowScale, 1);

		poleGlows.forEach(({ holder, mesh, material }) => {
			holder.getWorldPosition(poleWorld);
			mesh.position.copy(poleWorld);
			mesh.quaternion.copy(camera.quaternion);
			const s = 0.42 + 0.06 * Math.sin(t * 4.0 + holder.position.y);
			mesh.scale.set(s, s, 1);
			material.uniforms.uTime.value = t;
			material.uniforms.uOpacity.value = smoothstep(0.55, 1.5, t) * (0.24 + 0.06 * Math.sin(t * 6.0));
		});

		starfield.material.uniforms.uTime.value = t;
		starfield.material.uniforms.uVis.value = smoothstep(0.02, 0.6, t) * (0.82 + smoothstep(3.0, 4.2, t) * 0.22);
		dust.material.uniforms.uTime.value = t;
		dust.material.uniforms.uVis.value = smoothstep(0.15, 0.85, t) * (0.65 + smoothstep(3.0, 4.2, t) * 0.4);
	}

	function renderAt(t) {
		const fade = smoothstep(0.0, 0.42, t);
		const wash = smoothstep(3.6, 4.55, t) * 0.055;
		const bloomStrength =
			0.58 +
			smoothstep(0.7, 1.6, t) * 0.1 +
			smoothstep(3.3, 4.5, t) * 0.26;

		updateCamera(t);
		updatePulsar(t);

		pipeline.composite.uniforms.tScene.value = sceneRT.texture;
		pipeline.composite.uniforms.tBloom.value = bloomRT.texture;
		pipeline.composite.uniforms.uBloomStrength.value = bloomStrength;
		pipeline.composite.uniforms.uFade.value = fade;
		pipeline.composite.uniforms.uWash.value = wash;
		pipeline.composite.uniforms.uTime.value = t;
		pipeline.composite.uniforms.uSaturation.value = 1.06 + smoothstep(3.4, 4.4, t) * 0.08;

		renderer.setRenderTarget(sceneRT);
		renderer.clear();
		renderer.render(scene, camera);

		pipeline.bright.uniforms.tDiffuse.value = sceneRT.texture;
		pipeline.pass(pipeline.bright, bloomRT);

		pipeline.blur.uniforms.uTexel.value.set(1 / bloomRT.width, 1 / bloomRT.height);
		pipeline.blur.uniforms.tDiffuse.value = bloomRT.texture;
		pipeline.blur.uniforms.uDir.value.set(1, 0);
		pipeline.pass(pipeline.blur, bloomTemp);

		pipeline.blur.uniforms.tDiffuse.value = bloomTemp.texture;
		pipeline.blur.uniforms.uDir.value.set(0, 1);
		pipeline.pass(pipeline.blur, bloomRT);

		pipeline.blur.uniforms.tDiffuse.value = bloomRT.texture;
		pipeline.blur.uniforms.uDir.value.set(1, 0);
		pipeline.pass(pipeline.blur, bloomTemp);

		pipeline.blur.uniforms.tDiffuse.value = bloomTemp.texture;
		pipeline.blur.uniforms.uDir.value.set(0, 1);
		pipeline.pass(pipeline.blur, bloomRT);

		if (quality.bloomQuarter) {
			pipeline.blur.uniforms.uTexel.value.set(1 / bloomWide.width, 1 / bloomWide.height);
			pipeline.blur.uniforms.tDiffuse.value = bloomRT.texture;
			pipeline.blur.uniforms.uDir.value.set(1, 0);
			pipeline.pass(pipeline.blur, bloomWide);

			pipeline.blur.uniforms.tDiffuse.value = bloomWide.texture;
			pipeline.blur.uniforms.uDir.value.set(0, 1);
			pipeline.pass(pipeline.blur, bloomWideTemp);

			pipeline.blur.uniforms.tDiffuse.value = bloomWideTemp.texture;
			pipeline.blur.uniforms.uDir.value.set(1, 0);
			pipeline.pass(pipeline.blur, bloomWide);

			pipeline.blur.uniforms.tDiffuse.value = bloomWide.texture;
			pipeline.blur.uniforms.uDir.value.set(0, 1);
			pipeline.pass(pipeline.blur, bloomWideTemp);

			pipeline.composite.uniforms.tBloomWide.value = bloomWideTemp.texture;
		} else {
			pipeline.composite.uniforms.tBloomWide.value = bloomRT.texture;
			pipeline.composite.uniforms.uBloomStrength.value = bloomStrength * 1.1;
		}

		renderer.setRenderTarget(null);
		renderer.clear();
		pipeline.pass(pipeline.composite, null);

		if (!quality.bloomQuarter) {
			pipeline.blur.uniforms.uTexel.value.set(1 / bloomRT.width, 1 / bloomRT.height);
		}
	}

	let lastFrameDelta = 1 / 60;

	function triggerTransition() {
		if (transitioned) return;
		transitioned = true;
		opts.onTransition();
	}

	function complete() {
		if (completed) return;
		completed = true;
		opts.onComplete();
	}

	function animate(now) {
		if (disposed) return;
		if (!started) {
			started = true;
			startTime = now;
			previousFrameTime = now;
		}

		const frozen = freeze !== null;
		const elapsed = frozen ? freeze : (now - startTime) / 1000;
		const t = Math.max(0, elapsed);
		const delta = frozen ? 0 : Math.min(0.05, Math.max(0.0001, (now - previousFrameTime) / 1000));
		lastFrameDelta = delta;
		previousFrameTime = now;

		if (!frozen) {
			if (t >= 3.75) triggerTransition();
			if (t >= 4.72) {
				complete();
				return;
			}

			if (t > 0.85 && t < 3.4) {
				fpsAccum += delta;
				fpsSamples++;
				if (fpsSamples >= 30) {
					const average = fpsAccum / fpsSamples;
					if (average > 0.028 && renderScale > 0.68) {
						lowFpsWindows++;
						renderScale = Math.max(0.66, renderScale * 0.84);
						resizeTargets();
					}
					fpsAccum = 0;
					fpsSamples = 0;
				}
			}
		}

		renderAt(t);

		if (frozen) return;
		frameHandle = requestAnimationFrame(animate);
	}

	function skip() {
		if (disposed || completed) return;
		triggerTransition();
		if (skipTimer) return;
		skipTimer = window.setTimeout(() => {
			complete();
			dispose();
		}, 480);
	}

	function dispose() {
		if (disposed) return;
		disposed = true;
		if (frameHandle) cancelAnimationFrame(frameHandle);
		if (skipTimer) clearTimeout(skipTimer);
		window.removeEventListener('resize', onResize);
		canvas.removeEventListener('webglcontextlost', handleContextLost);

		scene.traverse((object) => {
			if (object.geometry) object.geometry.dispose();
			if (object.material) {
				const materials = Array.isArray(object.material) ? object.material : [object.material];
				materials.forEach((material) => {
					if (material.uniforms) {
						Object.values(material.uniforms).forEach((uniform) => {
							if (uniform && uniform.value && uniform.value.isTexture) uniform.value.dispose();
						});
					}
					material.dispose();
				});
			}
		});

		sceneRT.dispose();
		bloomRT.dispose();
		bloomTemp.dispose();
		bloomWide.dispose();
		bloomWideTemp.dispose();
		pipeline.dispose();
		renderer.dispose();
		renderer.forceContextLoss();
	}

	// Debug/frame-inspection hook. Lets the intro render a deterministic frame.
	window.__silenIntro = {
		renderAt(t) {
			lastFrameDelta = 1 / 60;
			renderAt(Math.max(0, t));
		},
		skip,
		get quality() {
			return qualityTier;
		},
	};

	frameHandle = requestAnimationFrame(animate);

	return {
		skip,
		dispose,
		get quality() {
			return qualityTier;
		},
	};
}
