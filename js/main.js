(() => {
	const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const MOBILE = window.innerWidth < 768;

	// --- Elements ---
	const introEl = document.getElementById('intro');
	const introCanvas = document.getElementById('intro-canvas');
	const introFallback = document.getElementById('intro-fallback');
	const nav = document.getElementById('nav');
	const navLinks = document.getElementById('nav-links');
	const navToggle = document.getElementById('nav-toggle');
	const heroContent = document.getElementById('hero-content');
	const body = document.body;

	// --- Navigation (kept visible at all times) ---
	function initNav() {
		let menuOpen = false;

		if (navToggle && navLinks) {
			navToggle.addEventListener('click', () => {
				menuOpen = !menuOpen;
				navLinks.classList.toggle('nav-open', menuOpen);
				navToggle.setAttribute('aria-expanded', String(menuOpen));
			});

			navLinks.querySelectorAll('a').forEach((a) => {
				a.addEventListener('click', () => {
					menuOpen = false;
					navLinks.classList.remove('nav-open');
				});
			});
		}

		// Active section highlighting
		const sectionObserver = new IntersectionObserver(
			(entries) => {
				entries.forEach((entry) => {
					if (entry.isIntersecting) {
						const id = entry.target.id;
						navLinks.querySelectorAll('a').forEach((a) => {
							a.classList.toggle('nav-active', a.getAttribute('href') === '#' + id);
						});
					}
				});
			},
			{ threshold: 0.3, rootMargin: '-10% 0px -70px 0px' }
		);
		document.querySelectorAll('section[id]').forEach((s) => sectionObserver.observe(s));

		let ticking = false;
		function updateNav() {
			const y = window.scrollY;
			nav.style.background = y > 40 ? 'rgba(4, 6, 10, 0.85)' : 'rgba(4, 6, 10, 0.6)';
			nav.style.borderBottomColor = y > 40 ? 'var(--line)' : 'var(--line-dim)';
			ticking = false;
		}
		window.addEventListener('scroll', () => {
			if (!ticking) {
				window.requestAnimationFrame(updateNav);
				ticking = true;
			}
		}, { passive: true });
	}

	initNav();

	// --- Smooth scroll for anchor links ---
	document.querySelectorAll('a[href^="#"]').forEach((a) => {
		a.addEventListener('click', (e) => {
			const id = a.getAttribute('href').slice(1);
			if (!id) return;
			const el = document.getElementById(id);
			if (el) {
				e.preventDefault();
				el.scrollIntoView({ behavior: 'smooth', block: 'start' });
			}
		});
	});

	// --- Scroll reveals ---
	function initReveals() {
		const observer = new IntersectionObserver(
			(entries) => {
				entries.forEach((entry) => {
					if (entry.isIntersecting) {
						entry.target.classList.add('is-visible');
						observer.unobserve(entry.target);
					}
				});
			},
			{ threshold: 0.12, rootMargin: '0px 0px -80px 0px' }
		);
		document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));
	}

	// --- Parallax star drift ---
	const starsEl = document.getElementById('stars');
	let scrollTicking = false;
	window.addEventListener(
		'scroll',
		() => {
			if (REDUCED || !starsEl) return;
			if (!scrollTicking) {
				window.requestAnimationFrame(() => {
					starsEl.style.transform = `translate3d(0, ${window.scrollY * 0.12}px, 0)`;
					scrollTicking = false;
				});
				scrollTicking = true;
			}
		},
		{ passive: true }
	);

	// --- First Light intro ---
	const INTRO_DURATION = 5.0;

	function finishIntro() {
		sessionStorage.setItem('silen_intro_seen', '1');
		if (!introEl) return;
		introEl.classList.add('intro--finished');
		body.style.overflow = '';
		setTimeout(() => {
			introEl.style.display = 'none';
			if (heroContent) heroContent.classList.add('is-visible');
			initReveals();
		}, 1100);
	}

	function skipIntro() {
		sessionStorage.setItem('silen_intro_seen', '1');
		if (!introEl) return;
		introEl.style.display = 'none';
		body.style.overflow = '';
		if (heroContent) heroContent.classList.add('is-visible');
		initReveals();
	}

	// WebGL probe
	function hasWebGL() {
		try {
			const c = document.createElement('canvas');
			return !!(c.getContext('webgl') || c.getContext('experimental-webgl'));
		} catch (e) {
			return false;
		}
	}

	const SUPPORTS_WEBGL = hasWebGL();

	// Decide whether to attempt WebGL intro.
	const useWebGL = introEl && introCanvas && !REDUCED && SUPPORTS_WEBGL;

	if (useWebGL) {
		body.style.overflow = 'hidden';
		import('./vendor/three.module.js')
			.then((THREE) => runFirstLight(THREE, introCanvas, introEl, finishIntro, skipIntro))
			.catch(() => {
				setTimeout(finishIntro, INTRO_DURATION * 1000);
			});
	} else {
		if (introEl) {
			introCanvas.style.display = 'none';
			introFallback.style.display = 'flex';
		}
		setTimeout(finishIntro, INTRO_DURATION * 1000);
	}

	// --- GLSL Shaders ---

	const NOISE_SHADER = `
		// Simple 3D noise hash
		float hash(vec3 p) {
			p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
			p += dot(p, p.yzx + 19.19);
			return fract((p.x + p.y) * p.z);
		}

		float noise(vec3 p) {
			vec3 i = floor(p);
			vec3 f = fract(p);
			f = f * f * (3.0 - 2.0 * f);
			return mix(mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
						   mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
					   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
						   mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
		}

		float fbm(vec3 p) {
			float v = 0.0;
			float a = 0.5;
			vec3 shift = vec3(100.0);
			for (int i = 0; i < 5; ++i) {
				v += a * noise(p);
				p = p * 2.0 + shift;
				a *= 0.5;
			}
			return v;
		}
	`;

	// Volumetric beam shader - tapered energy jet with internal noise
	const BEAM_VERTEX = NOISE_SHADER + `
		uniform float uTime;
		uniform float uLength;
		uniform float uTaper;
		uniform float uRadius;
		attribute float uSide;
		attribute float uAlong;

		varying float vAlong;
		varying float vSide;
		varying vec3 vNormal;

		void main() {
			vAlong = uAlong;
			vSide = uSide;
			vNormal = normal;

			// Tapered cylinder: radius shrinks toward tip
			float taper = 1.0 - uAlong * uTaper;
			float r = uRadius * taper;

			// Position along local Z axis
			vec3 pos = position;
			pos.z = uAlong * uLength;
			pos.xy *= taper;

			// Subtle noise displacement for organic feel
			float n = fbm(vec3(pos.xy * 2.0, uTime * 0.5)) * 0.02;
			pos.xy += normal.xy * n;

			vec4 worldPos = modelViewMatrix * vec4(pos, 1.0);
			gl_Position = projectionMatrix * worldPos;
		}
	`;

	const BEAM_FRAGMENT = NOISE_SHADER + `
		uniform float uTime;
		uniform float uLength;
		uniform vec3 uCoreColor;
		uniform vec3 uEdgeColor;
		uniform float uOpacity;
		uniform float uGlow;
		varying float vAlong;
		varying float vSide;
		varying vec3 vNormal;

		void main() {
			// Distance from beam center axis (0 = center, 1 = edge)
			float dist = abs(vSide);

			// Taper: thinner toward tip
			float taper = 1.0 - vAlong * 0.7;

			// Volumetric falloff - center brightest, soft edges
			float edge = 1.0 - smoothstep(0.0, 0.85, dist);
			edge = pow(edge, 1.5) * taper;

			// Internal energy patterns using noise
			float energy = fbm(vec3(vAlong * 3.0, vSide * 4.0, uTime * 1.5));
			energy = smoothstep(0.4, 1.0, energy);

			// Brightness variation along length
			float lengthGlow = sin(vAlong * 3.14159) * 0.5 + 0.5;
			lengthGlow = pow(lengthGlow, 0.7);

			// Combine
			float intensity = edge * energy * lengthGlow * uGlow;

			// Color mix: bright core fading to edge color
			vec3 color = mix(uEdgeColor, uCoreColor, 1.0 - dist);
			color *= intensity;

			// Additive blending - alpha based on intensity
			float alpha = intensity * uOpacity;
			gl_FragColor = vec4(color, alpha);
		}
	`;

	// Star surface shader - detailed procedural surface
	const STAR_VERTEX = `
		varying vec3 vNormal;
		varying vec3 vPosition;
		varying vec2 vUv;

		void main() {
			vNormal = normal;
			vPosition = position;
			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
		}
	`;

	const STAR_FRAGMENT = NOISE_SHADER + `
		uniform float uTime;
		uniform vec3 uCoreColor;
		uniform vec3 uSurfaceColor;
		uniform float uGlow;
		varying vec3 vNormal;
		varying vec3 vPosition;
		varying vec2 vUv;

		void main() {
			// Procedural surface detail using noise
			vec3 p = vPosition * 4.0 + vec3(uTime * 0.2);
			float surf = fbm(p);
			surf = fbm(vec3(surf * 10.0, vPosition.x * 3.0, uTime * 0.3));

			// Surface variation - brighter patches
			float surface = 0.4 + 0.6 * surf;
			surface = pow(surface, 1.2);

			// Lighting from camera direction (approximate)
			vec3 viewDir = normalize(-vPosition);
			float light = max(0.0, dot(vNormal, viewDir));
			light = pow(light, 0.5);

			// Combine surface colors
			vec3 color = mix(uSurfaceColor, uCoreColor, surf);
			color *= (0.3 + 0.7 * light) * surface;
			color *= uGlow;

			// Atmosphere glow at edges (rim light)
			float rim = 1.0 - max(0.0, dot(vNormal, viewDir));
			rim = pow(rim, 3.0);
			vec3 atmosphere = mix(uCoreColor, uSurfaceColor, 0.5) * rim * 0.6;

			vec3 finalColor = color + atmosphere;

			// Soft alpha at very edges
			float alpha = 1.0 - rim * 0.3;
			gl_FragColor = vec4(finalColor, alpha);
		}
	`;

	// Beam core shader - bright narrow center
	const CORE_VERTEX = `
		uniform float uTime;
		uniform float uLength;
		attribute float uAlong;
		varying float vAlong;

		void main() {
			vAlong = uAlong;
			vec3 pos = position;
			pos.z = uAlong * uLength;
			vec4 worldPos = modelViewMatrix * vec4(pos, 1.0);
			gl_Position = projectionMatrix * worldPos;
		}
	`;

	const CORE_FRAGMENT = `
		uniform float uTime;
		uniform float uOpacity;
		uniform vec3 uColor;
		varying float vAlong;

		void main() {
			// Distance from center (2D in the quad)
			float dist = length(gl_PointCoord - vec2(0.5));
			// Soft circular core
			float core = 1.0 - smoothstep(0.0, 0.5, dist);
			core = pow(core, 3.0);

			// Subtle flicker
			float flicker = 0.9 + 0.1 * sin(uTime * 20.0 + vAlong * 10.0);
			core *= flicker;

			// Brightness along length - brightest in middle
			float lenGlow = sin(vAlong * 3.14159) * 0.5 + 0.5;
			core *= lenGlow;

			vec3 color = uColor * core;
			float alpha = core * uOpacity;
			gl_FragColor = vec4(color, alpha);
		}
	`;

	// Particle shader for explosion
	const PARTICLE_VERTEX = `
		uniform float uTime;
		uniform float uExplode;
		attribute vec3 pDir;
		attribute float pSpeed;
		attribute float pLife;
		varying float pAlpha;

		void main() {
			vec3 pos = position;
			float t = 0.0;
			if (uExplode > 0.5) {
				t = uTime * pSpeed;
				pos += pDir * t * 12.0;
				// Drag slows particles over time
				pos *= 1.0 - smoothstep(0.0, 1.0, t * 0.3);
			}
			pAlpha = pLife;
			gl_PointSize = 2.0 * (1.0 - t * 0.4) * pLife;
			gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
		}
	`;

	const PARTICLE_FRAGMENT = `
		uniform float uTime;
		varying float pAlpha;

		void main() {
			float r = length(gl_PointCoord - vec2(0.5));
			float alpha = pAlpha * (1.0 - smoothstep(0.0, 0.7, r));
			alpha = pow(alpha, 1.5);
			if (alpha <= 0.0) discard;
			gl_FragColor = vec4(0.9, 0.95, 1.0, alpha);
		}
	`;

	function runFirstLight(THREE, canvas, introEl, onFinish, onSkip) {
		let width = window.innerWidth;
		let height = window.innerHeight;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);

		const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
		renderer.setSize(width, height);
		renderer.setPixelRatio(dpr);
		renderer.setClearColor(0x010204, 1);

		const scene = new THREE.Scene();
		const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 400);
		camera.position.set(8, 0, 18);
		camera.lookAt(0, 0, 0);

		// === Neutron star ===
		const star = new THREE.Mesh(
			new THREE.SphereGeometry(0.7, 64, 64),
			new THREE.ShaderMaterial({
				uniforms: {
					uTime: { value: 0 },
					uCoreColor: { value: new THREE.Color(0xffffff) },
					uSurfaceColor: { value: new THREE.Color(0x9fc3e6) },
					uGlow: { value: 1.0 },
				},
				vertexShader: STAR_VERTEX,
				fragmentShader: STAR_FRAGMENT,
				transparent: true,
				blending: THREE.AdditiveBlending,
				depthWrite: false,
			})
		);
		scene.add(star);

		// Star atmosphere
		const atmos = new THREE.Mesh(
			new THREE.SphereGeometry(1.5, 64, 64),
			new THREE.ShaderMaterial({
				uniforms: {
					uTime: { value: 0 },
					uCoreColor: { value: new THREE.Color(0x7ea4c8) },
					uSurfaceColor: { value: new THREE.Color(0x5c7a99) },
					uGlow: { value: 0.5 },
				},
				vertexShader: STAR_VERTEX,
				fragmentShader: STAR_FRAGMENT,
				transparent: true,
				blending: THREE.AdditiveBlending,
				depthWrite: false,
			})
		);
		atmos.scale.setScalar(1.0);
		scene.add(atmos);

		// === Volumetric radiation beams ===
		const beamLen = 26;
		const beamRad = 0.5;

		function makeBeam(colorHex) {
			const segments = 24;
			const rings = 48;
			const positions = [];
			const normals = [];
			const uvs = [];
			const indices = [];
			const sides = [];
			const alongs = [];

			for (let r = 0; r <= rings; r++) {
				const along = r / rings;
				const radius = beamRad * (1.0 - along * 0.6);
				for (let s = 0; s <= segments; s++) {
					const side = s / segments;
					const angle = side * Math.PI * 2;
					const x = Math.cos(angle) * radius;
					const y = Math.sin(angle) * radius;
					const z = along * beamLen;
					positions.push(x, y, z);
					normals.push(Math.cos(angle), Math.sin(angle), 0);
					uvs.push(side, along);
					sides.push(side);
					alongs.push(along);
				}
			}

			for (let r = 0; r < rings; r++) {
				for (let s = 0; s < segments; s++) {
					const i0 = r * (segments + 1) + s;
					const i1 = i0 + 1;
					const i2 = (r + 1) * (segments + 1) + s;
					const i3 = i2 + 1;
					indices.push(i0, i2, i1, i2, i3, i1);
				}
			}

			const geo = new THREE.BufferGeometry();
			geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
			geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
			geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
			geo.setAttribute('uSide', new THREE.Float32BufferAttribute(sides, 1));
			geo.setAttribute('uAlong', new THREE.Float32BufferAttribute(alongs, 1));
			geo.setIndex(indices);

			const mat = new THREE.ShaderMaterial({
				uniforms: {
					uTime: { value: 0 },
					uLength: { value: beamLen },
					uTaper: { value: 0.6 },
					uRadius: { value: beamRad },
					uCoreColor: { value: new THREE.Color(colorHex) },
					uEdgeColor: { value: new THREE.Color(colorHex) },
					uOpacity: { value: 0 },
					uGlow: { value: 0 },
				},
				vertexShader: BEAM_VERTEX,
				fragmentShader: BEAM_FRAGMENT,
				transparent: true,
				blending: THREE.AdditiveBlending,
				depthWrite: false,
				side: THREE.DoubleSide,
			});

			const mesh = new THREE.Mesh(geo, mat);
			return mesh;
		}

		const beamA = makeBeam(0x9fc3e6);
		const beamB = makeBeam(0x9fc3e6);
		scene.add(beamA, beamB);

		// Beam cores - bright narrow centers
		const coreGeo = new THREE.PlaneGeometry(0.08, beamLen, 4, 48);
		const corePos = coreGeo.attributes.position;
		for (let i = 0; i < corePos.count; i++) {
			const z = corePos.getZ(i);
			corePos.setZ(i, z - beamLen / 2);
		}
		coreGeo.attributes.position.needsUpdate = true;

		const coreMat = new THREE.ShaderMaterial({
			uniforms: {
				uTime: { value: 0 },
				uOpacity: { value: 0 },
				uColor: { value: new THREE.Color(0xffffff) },
			},
			vertexShader: CORE_VERTEX,
			fragmentShader: CORE_FRAGMENT,
			transparent: true,
			blending: THREE.AdditiveBlending,
			depthWrite: false,
		});
		const beamCoreA = new THREE.Mesh(coreGeo, coreMat);
		const beamCoreB = new THREE.Mesh(coreGeo, coreMat);
		scene.add(beamCoreA, beamCoreB);

		// === Curved magnetic field lines ===
		const fieldLines = [];
		for (let i = 0; i < 5; i++) {
			const radius = 0.6 + i * 0.5;
			const curve = new THREE.EllipseCurve(0, 0, radius, radius * 0.45, 0, 2 * Math.PI, false, 0);
			const pts = curve.getPoints(60).map((p) => new THREE.Vector3(p.x, p.y, 0));
			const geo = new THREE.BufferGeometry().setFromPoints(pts);
			const mat = new THREE.LineBasicMaterial({
				color: i % 2 === 0 ? 0x5c7a99 : 0x7ea4c8,
				transparent: true, opacity: 0,
			});
			const line = new THREE.LineLoop(geo, mat);
			line.rotation.x = 0.42;
			scene.add(line);
			fieldLines.push({ line, speed: 0.5 + i * 0.2, dir: i % 2 === 0 ? 1 : -1, delay: i * 0.08 });
		}

		// === Multi-layer starfield ===
		const starLayers = [];
		for (let layer = 0; layer < 3; layer++) {
			const count = layer === 0 ? (MOBILE ? 200 : 500) : layer === 1 ? (MOBILE ? 100 : 300) : (MOBILE ? 50 : 150);
			const depth = layer === 0 ? -20 : layer === 1 ? -50 : -90;
			const scale = layer === 0 ? 0.12 : layer === 1 ? 0.07 : 0.04;
			const pos = new Float32Array(count * 3);
			for (let i = 0; i < count; i++) {
				pos[i * 3] = (Math.random() - 0.5) * 120;
				pos[i * 3 + 1] = (Math.random() - 0.5) * 120;
				pos[i * 3 + 2] = depth + (Math.random() - 0.5) * 20;
			}
			const geo = new THREE.BufferGeometry();
			geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
			const mat = new THREE.PointsMaterial({
				color: 0xffffff, size: scale, transparent: true, opacity: 0,
			});
			const pts = new THREE.Points(geo, mat);
			scene.add(pts);
			starLayers.push({ points: pts, speed: 0.02 * (layer + 1), depth });
		}

		// === Explosion particles ===
		const pCount = MOBILE ? 1000 : 4000;
		const pPos = new Float32Array(pCount * 3);
		const pDir = new Float32Array(pCount * 3);
		const pSpeed = new Float32Array(pCount);
		const pLife = new Float32Array(pCount);
		const pCol = new Float32Array(pCount * 3);
		for (let i = 0; i < pCount; i++) {
			const phi = Math.random() * Math.PI;
			const theta = Math.random() * 2 * Math.PI;
			pPos[i * 3] = 0;
			pPos[i * 3 + 1] = 0;
			pPos[i * 3 + 2] = 0;
			pDir[i * 3] = Math.sin(phi) * Math.cos(theta);
			pDir[i * 3 + 1] = Math.sin(phi) * Math.sin(theta);
			pDir[i * 3 + 2] = Math.cos(phi);
			pSpeed[i] = 0.5 + Math.random() * 1.5;
			pLife[i] = 0.6 + Math.random() * 0.8;
			const c = i % 3;
			pCol[i * 3] = c === 0 ? 1 : c === 1 ? 0.62 : 0.49;
			pCol[i * 3 + 1] = c === 0 ? 1 : c === 1 ? 0.77 : 0.77;
			pCol[i * 3 + 2] = c === 0 ? 1 : c === 1 ? 0.9 : 0.78;
		}
		const pGeo = new THREE.BufferGeometry();
		pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
		pGeo.setAttribute('pDir', new THREE.BufferAttribute(pDir, 3));
		pGeo.setAttribute('pSpeed', new THREE.BufferAttribute(pSpeed, 1));
		pGeo.setAttribute('pLife', new THREE.BufferAttribute(pLife, 1));
		pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
		const pMat = new THREE.ShaderMaterial({
			uniforms: {
				uTime: { value: 0 },
				uExplode: { value: 0 },
			},
			vertexShader: PARTICLE_VERTEX,
			fragmentShader: PARTICLE_FRAGMENT,
			transparent: true,
			blending: THREE.AdditiveBlending,
			depthWrite: false,
			vertexColors: true,
		});
		const particles = new THREE.Points(pGeo, pMat);
		scene.add(particles);

		// === Expanding shockwaves ===
		const shockwaves = [];
		for (let i = 0; i < 3; i++) {
			const geo = new THREE.RingGeometry(0.05, 0.08, 120);
			const mat = new THREE.MeshBasicMaterial({
				color: i === 0 ? 0xffffff : i === 1 ? 0x9fc3e6 : 0x7ea4c8,
				transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
			});
			const sw = new THREE.Mesh(geo, mat);
			sw.rotation.x = Math.PI / 2;
			scene.add(sw);
			shockwaves.push({ mesh: sw, delay: i * 0.05 });
		}

		// === Screen light wash ===
		const washGeo = new THREE.PlaneGeometry(400, 400);
		const washMat = new THREE.MeshBasicMaterial({
			color: 0x9fc3e6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
		});
		const lightWash = new THREE.Mesh(washGeo, washMat);
		lightWash.position.z = -10;
		scene.add(lightWash);

		function onResize() {
			width = window.innerWidth;
			height = window.innerHeight;
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			renderer.setSize(width, height);
		}
		window.addEventListener('resize', onResize);

		let destroyed = false;

		function dispose() {
			if (destroyed) return;
			destroyed = true;
			window.removeEventListener('resize', onResize);
			const skipBtn = document.getElementById('intro-skip');
			if (skipBtn) skipBtn.removeEventListener('click', handleSkip);
			[star, atmos, beamA, beamB, beamCoreA, beamCoreB, particles, lightWash].forEach((o) => {
				if (o && o.geometry) o.geometry.dispose();
				if (o && o.material) o.material.dispose();
			});
			fieldLines.forEach((f) => {
				if (f.line && f.line.geometry) f.line.geometry.dispose();
				if (f.line && f.line.material) f.line.material.dispose();
			});
			shockwaves.forEach((s) => {
				if (s.mesh && s.mesh.geometry) s.mesh.geometry.dispose();
				if (s.mesh && s.mesh.material) s.mesh.material.dispose();
			});
			starLayers.forEach((l) => {
				if (l.points && l.points.geometry) l.points.geometry.dispose();
				if (l.points && l.points.material) l.points.material.dispose();
			});
			renderer.dispose();
		}

		function handleSkip() {
			onSkip();
			dispose();
		}
		const skipBtn = document.getElementById('intro-skip');
		if (skipBtn) skipBtn.addEventListener('click', handleSkip);

		function easeInOutCubic(t) {
			return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
		}

		function smoothstep(lo, hi, t) {
			const x = Math.max(0, Math.min(1, (t - lo) / (hi - lo)));
			return x * x * (3 - 2 * x);
		}

		const startTime = performance.now();

		function animate(now) {
			if (destroyed) return;

			const t = (now - startTime) / 1000;
			if (t >= INTRO_DURATION) {
				onFinish();
				dispose();
				return;
			}

			const pr = Math.min(t / INTRO_DURATION, 1);

			// Update star shader time
			star.material.uniforms.uTime.value = t;
			atmos.material.uniforms.uTime.value = t;
			beamA.material.uniforms.uTime.value = t;
			beamB.material.uniforms.uTime.value = t;
			beamCoreA.material.uniforms.uTime.value = t;
			beamCoreB.material.uniforms.uTime.value = t;
			particles.material.uniforms.uTime.value = t;

			// === STAGE 1: 0.0-0.6 — star emerges from darkness ===
			const ignite = smoothstep(0, 0.6, t);
			star.material.uniforms.uGlow.value = ignite;
			atmos.material.uniforms.uGlow.value = ignite * 0.4;
			star.scale.setScalar(0.1 + 0.9 * ignite);
			atmos.scale.setScalar(0.5 + 0.5 * ignite);
			star.material.opacity = ignite;
			atmos.material.opacity = ignite * 0.5;

			// Camera slowly approaches
			camera.position.z = 18 - ignite * 4;
			camera.position.x = 8 - ignite * 2;
			camera.lookAt(0, 0, 0);

			// === STAGE 2: 0.6-2.2 — beams emerge, rotation accelerates ===
			const beamEase = smoothstep(0.6, 2.2, t);
			beamA.material.uniforms.uOpacity.value = beamEase * 0.8;
			beamB.material.uniforms.uOpacity.value = beamEase * 0.8;
			beamA.material.uniforms.uGlow.value = beamEase;
			beamB.material.uniforms.uGlow.value = beamEase;
			beamCoreA.material.uniforms.uOpacity.value = beamEase;
			beamCoreB.material.uniforms.uOpacity.value = beamEase;

			// Rotation around Y (rotation axis) - accelerates
			const rotSpeed = 0.6 + 3.0 * beamEase;
			const rot = t * rotSpeed + beamEase * beamEase * 1.0;
			beamA.rotation.y = rot;
			beamB.rotation.y = rot;

			// Tilted magnetic axis - beams offset from rotation axis
			const magneticTilt = 0.45;
			const beamZ = beamLen / 2;
			beamA.position.set(Math.sin(magneticTilt) * 0.3, Math.cos(magneticTilt) * 0.1, beamZ);
			beamB.position.set(-Math.sin(magneticTilt) * 0.3, -Math.cos(magneticTilt) * 0.1, -beamZ);
			beamA.rotation.x = magneticTilt;
			beamB.rotation.x = magneticTilt;
			beamB.rotation.z = Math.PI;

			// Beam cores align with beams
			beamCoreA.position.copy(beamA.position);
			beamCoreB.position.copy(beamB.position);
			beamCoreA.rotation.copy(beamA.rotation);
			beamCoreB.rotation.copy(beamB.rotation);

			// Field lines rotate with magnetic axis
			fieldLines.forEach((f, i) => {
				const re = smoothstep(0.6 + f.delay, 2.2, t);
				f.line.opacity = 0.25 * re;
				f.line.rotation.y = rot * f.dir;
				f.line.rotation.x = magneticTilt;
				f.line.rotation.z = t * 0.1 * f.dir;
			});

			// Beam pulse
			const beamPulse = 0.6 + 0.4 * Math.sin(t * 18) * beamEase;
			beamA.scale.setScalar(1 + beamPulse * 0.15);
			beamB.scale.setScalar(1 + beamPulse * 0.15);

			// === STAGE 3: 2.2-3.2 — luminosity builds to blinding ===
			const build = smoothstep(2.2, 3.2, t);
			star.material.uniforms.uGlow.value = ignite + build * 0.6;
			atmos.material.uniforms.uGlow.value = ignite * 0.4 + build * 0.4;
			star.material.opacity = Math.min(1.0, ignite + build * 0.4);
			atmos.material.opacity = Math.min(1.0, (ignite + build * 0.4) * 0.5);
			star.scale.setScalar(1.2 + build * 0.3);

			// Star plasma swirl
			star.rotation.y = t * 0.5;

			// Stars brighten
			starLayers.forEach((l) => {
				l.points.material.opacity = build * 0.7;
			});

			// Camera moves subtly around
			camera.position.z = 14 - build * 3;
			camera.position.x = 6 - build * 1;

			// === STAGE 4: 3.0-3.3 — THE CINEMATIC EXPLOSION ===
			if (t >= 3.0 && t < 3.3) {
				const b = (t - 3.0) / 0.3;
				const be = easeInOutCubic(b);

				// Beams flare then dissolve into particle streams
				beamA.material.uniforms.uOpacity.value = beamEase * (1.0 - be);
				beamB.material.uniforms.uOpacity.value = beamEase * (1.0 - be);
				beamA.material.uniforms.uGlow.value = beamEase * (1.0 - be * 0.5);
				beamB.material.uniforms.uGlow.value = beamEase * (1.0 - be * 0.5);
				beamA.scale.setScalar(1.0 + be * 3.0);
				beamB.scale.setScalar(1.0 + be * 3.0);

				// Primary expanding shockwave (spherical, translucent)
				shockwaves[0].mesh.scale.setScalar(1.0 + be * 1200);
				shockwaves[0].mesh.opacity = 0.9 * (1.0 - be * 0.6);
				shockwaves[1].mesh.scale.setScalar(1.0 + be * 700);
				shockwaves[1].mesh.opacity = 0.6 * (1.0 - be * 0.5);

				// Star dissolves rapidly into luminous fragments
				star.material.opacity = Math.max(0.0, 1.0 - be * 1.4);
				star.scale.setScalar(1.0 + be * 6.0);
				atmos.material.opacity = Math.max(0.0, 1.0 - be * 1.2);
				atmos.scale.setScalar(1.0 + be * 4.0);

				// Explode particles outward from star surface in all directions
				particles.material.uniforms.uExplode.value = 1.0;
				for (let i = 0; i < pCount; i++) {
					const push = 0.1 + be * 9.0;
					// Add slight random variation to velocity
					const jitter = 1.0 + (Math.sin(i * 17.3) * 0.3);
					pPos[i * 3] = pDir[i * 3] * push * jitter;
					pPos[i * 3 + 1] = pDir[i * 3 + 1] * push * jitter;
					pPos[i * 3 + 2] = pDir[i * 3 + 2] * push * jitter;
				}
				pGeo.attributes.position.needsUpdate = true;
				particles.material.opacity = 0.5 + 0.5 * Math.sin(b * Math.PI);

				// Camera slams forward through the particle field
				const explShake = Math.sin(t * 80) * be * 0.9;
				camera.position.set(explShake * 4, explShake * 3, 11 - be * 11);
				camera.lookAt(0, 0, 0);

				// Brief illuminating flash
				lightWash.opacity = be * 0.6;
				lightWash.material.color.setHSL(0.58, 0.9, 0.95 - be * 0.3);
			}

			// === STAGE 5: 3.3-4.5 — shockwave expands, fragments disperse ===
			if (t >= 3.3 && t < 4.5) {
				const d = smoothstep(3.3, 4.5, t);

				// Shockwaves continue expanding and fading
				shockwaves.forEach((sw, i) => {
					const remaining = Math.max(0.0, sw.mesh.opacity);
					sw.mesh.opacity = Math.max(0.0, remaining * (1.0 - d * 0.8));
				});

				// Beams fully dissolved
				beamA.material.uniforms.uOpacity.value = 0;
				beamB.material.uniforms.uOpacity.value = 0;
				beamCoreA.material.uniforms.uOpacity.value = 0;
				beamCoreB.material.uniforms.uOpacity.value = 0;

				// Particles disperse and cool
				particles.material.opacity = Math.max(0.0, particles.material.opacity * (1.0 - d * 1.1));

				// Star is gone
				star.material.opacity = 0;
				atmos.material.opacity = 0;

				// Field lines fade
				fieldLines.forEach((f) => {
					f.line.opacity = Math.max(0.0, f.line.opacity * (1.0 - d * 1.2));
				});

				// Starfield dims as light wash takes over
				starLayers.forEach((l) => {
					l.points.material.opacity = Math.max(0.0, l.points.material.opacity * (1.0 - d));
				});

				// Light wash: bright flash then settles into website background
				const flashPeak = Math.min((t - 3.3) / 0.4, 1.0);
				lightWash.opacity = 0.6 * (1.0 - flashPeak * 0.5) * (1.0 - d * 0.7);
				lightWash.material.color.setHSL(0.58, 0.9, 0.9 - d * 0.4);

				// Camera pulls back smoothly through dispersing particles
				camera.position.set(
					6 * (1.0 - d * 0.5),
					0,
					11 * (1.0 - d * 0.3) + d * 2
				);
				camera.lookAt(0, 0, 0);
			}

			// === STAGE 6: 4.5-5.0 — particles fade, website emerges seamlessly ===
			if (t >= 4.5) {
				const d = smoothstep(4.5, 5.0, t);

				// Final fade of all explosion elements
				particles.material.opacity = Math.max(0.0, particles.material.opacity * (1.0 - d * 2.0));
				shockwaves.forEach((sw) => {
					sw.mesh.opacity = Math.max(0.0, sw.mesh.opacity * (1.0 - d * 2.0));
				});
				lightWash.opacity = Math.max(0.0, lightWash.opacity * (1.0 - d * 1.5));

				// Camera settles into final position for website reveal
				camera.position.set(0, 0, 16);
				camera.lookAt(0, 0, 0);
			}

			renderer.render(scene, camera);
			requestAnimationFrame(animate);
		}

		requestAnimationFrame(animate);
	}
})();
