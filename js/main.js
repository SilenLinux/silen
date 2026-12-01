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
	const INTRO_DURATION = 4.0;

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

	// Volumetric beam shader
	const BEAM_VERTEX = NOISE_SHADER + `
		uniform float uTime;
		uniform float uLength;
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
			float taper = 1.0 - uAlong * 0.6;
			float r = uRadius * taper;

			// Position along local Z axis
			vec3 pos = position;
			pos.z = uAlong * uLength;
			pos.xy *= taper;

			// Organic turbulence displacement
			float n = fbm(vec3(pos.xy * 3.0, uTime * 2.0)) * 0.03;
			pos.xy += normal.xy * n;

			vec4 worldPos = modelViewMatrix * vec4(pos, 1.0);
			gl_Position = projectionMatrix * worldPos;
		}
	`;

	const BEAM_FRAGMENT = `
		uniform float uTime;
		uniform vec3 uCoreColor;
		uniform vec3 uEdgeColor;
		uniform float uOpacity;
		uniform float uGlow;
		varying float vAlong;
		varying float vSide;
		varying vec3 vNormal;

		void main() {
			// Distance from beam center axis
			float dist = abs(vSide);

			// Taper toward tip
			float taper = 1.0 - vAlong * 0.6;

			// Volumetric falloff - center brightest, soft edges
			float edge = 1.0 - smoothstep(0.0, 0.85, dist);
			edge = pow(edge, 1.5) * taper;

			// Internal plasma turbulence
			float energy = fract(sin(dot(vec3(vAlong * 4.0, vSide * 5.0, uTime * 3.0), vec3(12.9898, 78.233, 45.164))) * 43758.5453);
			energy = smoothstep(0.3, 1.0, energy);

			// Brightness variation along length
			float lengthGlow = sin(vAlong * 3.14159) * 0.5 + 0.5;
			lengthGlow = pow(lengthGlow, 0.6);

			// Combine
			float intensity = edge * energy * lengthGlow * uGlow;

			// Color: bright core fading to edge
			vec3 color = mix(uEdgeColor, uCoreColor, 1.0 - dist);
			color *= intensity;

			// Additive blending
			float alpha = intensity * uOpacity;
			gl_FragColor = vec4(color, alpha);
		}
	`;

	// Neutron star shader with procedural surface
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
			// Procedural surface detail
			vec3 p = vPosition * 5.0 + vec3(uTime * 0.3);
			float surf = fbm(p);
			surf = fbm(vec3(surf * 15.0, vPosition.x * 4.0, uTime * 0.2));

			// Surface variation
			float surface = 0.35 + 0.65 * surf;
			surface = pow(surface, 1.3);

			// Lighting from camera direction
			vec3 viewDir = normalize(-vPosition);
			float light = max(0.0, dot(vNormal, viewDir));
			light = pow(light, 0.6);

			// Combine surface colors
			vec3 color = mix(uSurfaceColor, uCoreColor, surf);
			color *= (0.25 + 0.75 * light) * surface;
			color *= uGlow;

			// Atmosphere rim glow
			float rim = 1.0 - max(0.0, dot(vNormal, viewDir));
			rim = pow(rim, 3.0);
			vec3 atmosphere = mix(uCoreColor, uSurfaceColor, 0.5) * rim * 0.5;

			vec3 finalColor = color + atmosphere;
			float alpha = 1.0 - rim * 0.2;
			gl_FragColor = vec4(finalColor, alpha);
		}
	`;

	// Beam core - bright narrow center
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
			float dist = length(gl_PointCoord - vec2(0.5));
			float core = 1.0 - smoothstep(0.0, 0.5, dist);
			core = pow(core, 3.0);

			// Subtle flicker
			float flicker = 0.92 + 0.08 * sin(uTime * 25.0 + vAlong * 12.0);
			core *= flicker;

			// Brightness along length - brightest in middle
			float lenGlow = sin(vAlong * 3.14159) * 0.5 + 0.5;
			core *= lenGlow;

			vec3 color = uColor * core;
			float alpha = core * uOpacity;
			gl_FragColor = vec4(color, alpha);
		}
	`;

	// Fast-moving particles along beams
	const TRAIL_VERTEX = `
		uniform float uTime;
		uniform float uLength;
		attribute float tIndex;
		attribute float tOffset;
		varying float tAlpha;

		void main() {
			// Particle travels along beam length over time
			float phase = mod(uTime * 4.0 + tOffset, 1.0);
			float z = phase * uLength;

			vec3 pos = position;
			pos.z = z;
			pos.xy *= 0.15;

			// Small lateral jitter
			pos.x += sin(uTime * 5.0 + tIndex * 7.0) * 0.02;
			pos.y += cos(uTime * 4.0 + tIndex * 5.0) * 0.02;

			tAlpha = 1.0 - phase;
			gl_PointSize = 2.5 * (1.0 - phase * 0.5);
			gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
		}
	`;

	const TRAIL_FRAGMENT = `
		varying float tAlpha;

		void main() {
			float r = length(gl_PointCoord - vec2(0.5));
			float alpha = tAlpha * (1.0 - smoothstep(0.0, 0.7, r));
			if (alpha <= 0.0) discard;
			gl_FragColor = vec4(1.0, 1.0, 1.0, alpha);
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
		camera.position.set(6, 0, 20);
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

		// === Pulsar group (rotates as a unit) ===
		const pulsarGroup = new THREE.Group();
		scene.add(pulsarGroup);

		// Star atmosphere
		const atmos = new THREE.Mesh(
			new THREE.SphereGeometry(1.8, 64, 64),
			new THREE.ShaderMaterial({
				uniforms: {
					uTime: { value: 0 },
					uCoreColor: { value: new THREE.Color(0x7ea4c8) },
					uSurfaceColor: { value: new THREE.Color(0x5c7a99) },
					uGlow: { value: 0.6 },
				},
				vertexShader: STAR_VERTEX,
				fragmentShader: STAR_FRAGMENT,
				transparent: true,
				blending: THREE.AdditiveBlending,
				depthWrite: false,
			})
		);
		scene.add(atmos);

		// === Volumetric radiation beams ===
		const beamLen = 28;
		const beamRad = 0.45;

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
				const radius = beamRad * (1.0 - along * 0.5);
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
		pulsarGroup.add(beamA, beamB);

		// Beam cores
		const coreGeo = new THREE.PlaneGeometry(0.06, beamLen, 4, 48);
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
		pulsarGroup.add(beamCoreA, beamCoreB);

		// Trail particles along beams
		const trailCount = MOBILE ? 60 : 120;
		const trailPos = new Float32Array(trailCount * 3);
		const trailIdx = new Float32Array(trailCount);
		const trailOff = new Float32Array(trailCount);
		for (let i = 0; i < trailCount; i++) {
			trailPos[i * 3] = 0;
			trailPos[i * 3 + 1] = 0;
			trailPos[i * 3 + 2] = 0;
			trailIdx[i] = i / trailCount;
			trailOff[i] = Math.random();
		}
		const trailGeo = new THREE.BufferGeometry();
		trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
		trailGeo.setAttribute('tIndex', new THREE.BufferAttribute(trailIdx, 1));
		trailGeo.setAttribute('tOffset', new THREE.BufferAttribute(trailOff, 1));
		const trailMat = new THREE.ShaderMaterial({
			uniforms: {
				uTime: { value: 0 },
				uLength: { value: beamLen },
			},
			vertexShader: TRAIL_VERTEX,
			fragmentShader: TRAIL_FRAGMENT,
			transparent: true,
			blending: THREE.AdditiveBlending,
			depthWrite: false,
		});
		const trailA = new THREE.Points(trailGeo, trailMat);
		const trailB = new THREE.Points(trailGeo, trailMat);
		pulsarGroup.add(trailA, trailB);
		trailB.rotation.z = Math.PI;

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
			line.rotation.x = 0.45;
			pulsarGroup.add(line);
			fieldLines.push({ line, speed: 0.6 + i * 0.2, dir: i % 2 === 0 ? 1 : -1, delay: i * 0.08 });
		}

		// === Multi-layer starfield ===
		const starLayers = [];
		for (let layer = 0; layer < 3; layer++) {
			const count = layer === 0 ? (MOBILE ? 200 : 500) : layer === 1 ? (MOBILE ? 100 : 300) : (MOBILE ? 50 : 150);
			const depth = layer === 0 ? -30 : layer === 1 ? -70 : -120;
			const scale = layer === 0 ? 0.14 : layer === 1 ? 0.08 : 0.05;
			const pos = new Float32Array(count * 3);
			for (let i = 0; i < count; i++) {
				pos[i * 3] = (Math.random() - 0.5) * 140;
				pos[i * 3 + 1] = (Math.random() - 0.5) * 140;
				pos[i * 3 + 2] = depth + (Math.random() - 0.5) * 30;
			}
			const geo = new THREE.BufferGeometry();
			geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
			const mat = new THREE.PointsMaterial({
				color: 0xffffff, size: scale, transparent: true, opacity: 0,
			});
			const pts = new THREE.Points(geo, mat);
			scene.add(pts);
			starLayers.push({ points: pts, speed: 0.03 * (layer + 1), depth });
		}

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
			[star, atmos, beamA, beamB, beamCoreA, beamCoreB, trailA, trailB].forEach((o) => {
				if (o && o.geometry) o.geometry.dispose();
				if (o && o.material) o.material.dispose();
			});
			fieldLines.forEach((f) => {
				if (f.line && f.line.geometry) f.line.geometry.dispose();
				if (f.line && f.line.material) f.line.material.dispose();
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

			// Update shader time
			star.material.uniforms.uTime.value = t;
			atmos.material.uniforms.uTime.value = t;
			beamA.material.uniforms.uTime.value = t;
			beamB.material.uniforms.uTime.value = t;
			beamCoreA.material.uniforms.uTime.value = t;
			beamCoreB.material.uniforms.uTime.value = t;
			trailA.material.uniforms.uTime.value = t;
			trailB.material.uniforms.uTime.value = t;

			// === STAGE 1: 0.0-0.5 — star emerges from darkness ===
			const ignite = smoothstep(0, 0.5, t);
			star.material.uniforms.uGlow.value = ignite;
			atmos.material.uniforms.uGlow.value = ignite * 0.5;
			star.scale.setScalar(0.1 + 0.9 * ignite);
			atmos.scale.setScalar(0.5 + 0.5 * ignite);
			star.material.opacity = ignite;
			atmos.material.opacity = ignite * 0.5;

			// Camera slowly approaches
			camera.position.z = 20 - ignite * 3;
			camera.position.x = 6 - ignite * 1.5;
			camera.lookAt(0, 0, 0);

			// === STAGE 2: 0.5-1.5 — beams emerge ===
			const beamEase = smoothstep(0.5, 1.5, t);
			beamA.material.uniforms.uOpacity.value = beamEase * 0.85;
			beamB.material.uniforms.uOpacity.value = beamEase * 0.85;
			beamA.material.uniforms.uGlow.value = beamEase;
			beamB.material.uniforms.uGlow.value = beamEase;
			beamCoreA.material.uniforms.uOpacity.value = beamEase;
			beamCoreB.material.uniforms.uOpacity.value = beamEase;

			// === STAGE 3: 1.5-2.8 — rapid rotation, accelerating ===
			const rotEase = smoothstep(1.5, 2.8, t);
			const rotSpeed = 2.0 + 8.0 * rotEase;
			const rot = t * rotSpeed + rotEase * rotEase * 2.0;
			pulsarGroup.rotation.y = rot;
			pulsarGroup.rotation.z = Math.sin(t * 3) * 0.15 * rotEase;

			// Tilted magnetic axis - beams extend from star center outward
			const magneticTilt = 0.5;
			beamA.position.set(0, 0, 0);
			beamB.position.set(0, 0, 0);
			beamA.rotation.x = magneticTilt;
			beamB.rotation.x = magneticTilt;
			beamB.rotation.z = Math.PI;

			// Beam cores align with beams
			beamCoreA.position.copy(beamA.position);
			beamCoreB.position.copy(beamB.position);
			beamCoreA.rotation.copy(beamA.rotation);
			beamCoreB.rotation.copy(beamB.rotation);

			// Beam pulse turbulence
			const beamPulse = 0.6 + 0.4 * Math.sin(t * 20) * rotEase;
			beamA.scale.setScalar(1 + beamPulse * 0.2);
			beamB.scale.setScalar(1 + beamPulse * 0.2);

			// Field lines spin with magnetic axis
			fieldLines.forEach((f, i) => {
				const re = smoothstep(0.5 + f.delay, 1.5, t);
				f.line.opacity = 0.28 * re;
				f.line.rotation.y = rot * f.dir;
				f.line.rotation.x = magneticTilt;
				f.line.rotation.z = t * 0.12 * f.dir;
			});

			// Star plasma swirl
			star.rotation.y = t * 0.8;

			// Stars brighten
			starLayers.forEach((l) => {
				l.points.material.opacity = rotEase * 0.75;
			});

			// Camera circles subtly around pulsar
			camera.position.z = 17 - rotEase * 4;
			camera.position.x = 4.5 * Math.cos(t * 0.8) + 1.5;
			camera.position.y = 2 * Math.sin(t * 0.6);
			camera.lookAt(0, 0, 0);

			// === STAGE 4: 2.8-3.5 — camera accelerates toward pulsar ===
			if (t >= 2.8) {
				const camEase = smoothstep(2.8, 3.5, t);

				// Beams flare intensely
				beamA.material.uniforms.uOpacity.value = beamEase * (1.0 + camEase * 0.3);
				beamB.material.uniforms.uOpacity.value = beamEase * (1.0 + camEase * 0.3);
				beamA.material.uniforms.uGlow.value = beamEase * (1.0 + camEase * 0.5);
				beamB.material.uniforms.uGlow.value = beamEase * (1.0 + camEase * 0.5);

				// Rapid rotation peaks
				const finalRot = t * (2.0 + 12.0) + 4.0;
				pulsarGroup.rotation.y = finalRot;

				// Camera slams forward through beams toward star
				const camZ = 13 - camEase * 11; // from 13 to 2
				const camX = camera.position.x * (1.0 - camEase * 0.7);
				const camY = camera.position.y * (1.0 - camEase * 0.7);
				camera.position.set(camX, camY, camZ);
				camera.lookAt(0, 0, 0);

				// Star grows in screen space
				star.scale.setScalar(1.0 + camEase * 1.5);
				atmos.scale.setScalar(1.0 + camEase * 2.0);
				atmos.material.opacity = Math.min(1.0, 0.5 + camEase * 0.6);

				// Streaking starfield effect
				starLayers.forEach((l) => {
					l.points.material.opacity = Math.min(1.0, rotEase * 0.75 + camEase * 0.3);
				});
			}

			// === STAGE 5: 3.5-4.0 — seamless transition into website ===
			if (t >= 3.5) {
				const d = smoothstep(3.5, 4.0, t);

				// Pulsar fades into light wash
				star.material.opacity = Math.max(0, 1 - d * 1.5);
				atmos.material.opacity = Math.max(0, atmos.material.opacity * (1 - d * 1.2));
				beamA.material.uniforms.uOpacity.value = Math.max(0, beamA.material.uniforms.uOpacity.value * (1 - d * 1.5));
				beamB.material.uniforms.uOpacity.value = Math.max(0, beamB.material.uniforms.uOpacity.value * (1 - d * 1.5));
				beamCoreA.material.uniforms.uOpacity.value = Math.max(0, beamCoreA.material.uniforms.uOpacity.value * (1 - d * 1.5));
				beamCoreB.material.uniforms.uOpacity.value = Math.max(0, beamCoreB.material.uniforms.uOpacity.value * (1 - d * 1.5));
				trailA.material.opacity = Math.max(0, trailA.material.opacity * (1 - d * 1.5));
				trailB.material.opacity = Math.max(0, trailB.material.opacity * (1 - d * 1.5));
				fieldLines.forEach((f) => {
					f.line.opacity = Math.max(0, f.line.opacity * (1 - d * 1.5));
				});
				starLayers.forEach((l) => {
					l.points.material.opacity = Math.max(0, l.points.material.opacity * (1 - d));
				});

				// Camera arrives at pulsar position
				camera.position.set(0, 0, 2);
				camera.lookAt(0, 0, 0);
			}

			renderer.render(scene, camera);
			requestAnimationFrame(animate);
		}

		requestAnimationFrame(animate);
	}
})();
