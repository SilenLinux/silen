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

	function runFirstLight(THREE, canvas, introEl, onFinish, onSkip) {
		let width = window.innerWidth;
		let height = window.innerHeight;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);

		const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
		renderer.setSize(width, height);
		renderer.setPixelRatio(dpr);
		renderer.setClearColor(0x010204, 1);

		const scene = new THREE.Scene();
		const camera = new THREE.PerspectiveCamera(65, width / height, 0.1, 400);
		camera.position.set(6, 0, 14);
		camera.lookAt(0, 0, 0);

		// === Pulsar container (rotates around Y = rotation axis) ===
		const pulsar = new THREE.Group();
		scene.add(pulsar);

		// === Neutron star core ===
		const core = new THREE.Mesh(
			new THREE.SphereGeometry(0.14, 64, 64),
			new THREE.MeshBasicMaterial({ color: 0xffffff })
		);
		scene.add(core);

		// Core glow layers
		const glowLayers = [];
		for (let i = 0; i < 5; i++) {
			const g = new THREE.Mesh(
				new THREE.SphereGeometry(0.4 + i * 0.9, 80, 80),
				new THREE.MeshBasicMaterial({
					color: i === 0 ? 0xffffff : i === 1 ? 0x9fc3e6 : 0x7ea4c8,
					transparent: true,
					opacity: 0,
					blending: THREE.AdditiveBlending,
				})
			);
			scene.add(g);
			glowLayers.push(g);
		}

		// === Radiation beams (the key element) ===
		// Two opposing beams along a tilted magnetic axis
		const beamLen = 32;
		const beamRad = 0.5;

		function makeBeam(color) {
			const geo = new THREE.CylinderGeometry(beamRad, beamRad, beamLen, 24);
			// CylinderGeometry extends along Y by default; rotate so it extends along Z
			geo.rotateX(Math.PI / 2);
			// Shift so beam starts at center (z=0) and extends to z=beamLen along +Z
			const pos = geo.attributes.position;
			for (let i = 0; i < pos.count; i++) {
				const z = pos.getZ(i);
				pos.setZ(i, z + beamLen / 2);
			}
			geo.attributes.position.needsUpdate = true;
			const mat = new THREE.MeshBasicMaterial({
				color,
				transparent: true,
				opacity: 0,
				blending: THREE.AdditiveBlending,
			});
			const mesh = new THREE.Mesh(geo, mat);
			// Outer glow around beam (volumetric look)
			const glowGeo = new THREE.CylinderGeometry(beamRad * 2.6, beamRad * 2.6, beamLen, 16);
			glowGeo.rotateX(Math.PI / 2);
			const gpos = glowGeo.attributes.position;
			for (let i = 0; i < gpos.count; i++) {
				const z = gpos.getZ(i);
				gpos.setZ(i, z + beamLen / 2);
			}
			glowGeo.attributes.position.needsUpdate = true;
			const glowMat = new THREE.MeshBasicMaterial({
				color,
				transparent: true,
				opacity: 0,
				blending: THREE.AdditiveBlending,
			});
			const glowMesh = new THREE.Mesh(glowGeo, glowMat);
			mesh.add(glowMesh);
			// Inner bright core of beam
			const coreGeo = new THREE.CylinderGeometry(beamRad * 0.5, beamRad * 0.5, beamLen, 12);
			coreGeo.rotateX(Math.PI / 2);
			const pos2 = coreGeo.attributes.position;
			for (let i = 0; i < pos2.count; i++) {
				const z = pos2.getZ(i);
				pos2.setZ(i, z + beamLen / 2);
			}
			coreGeo.attributes.position.needsUpdate = true;
			const coreMat = new THREE.MeshBasicMaterial({
				color: 0xffffff,
				transparent: true,
				opacity: 0,
				blending: THREE.AdditiveBlending,
			});
			const coreMesh = new THREE.Mesh(coreGeo, coreMat);
			mesh.add(coreMesh);
			mesh.userData = { coreMesh, glowMesh };
			return mesh;
		}

		const beamA = makeBeam(0x9fc3e6);
		const beamB = makeBeam(0x9fc3e6);
		pulsar.add(beamA, beamB);

		// Position beams oppositely, tilted magnetic axis
		// Rotation axis = Y; magnetic axis tilted ~24 deg from rotation axis
		const magneticTilt = 0.42;
		// Beam A extends along +Z (tilted), Beam B extends along -Z (tilted opposite)
		beamA.position.set(0, 0, 0);
		beamB.position.set(0, 0, 0);
		beamB.rotation.z = Math.PI; // point opposite direction
		beamA.rotation.x = magneticTilt;
		beamB.rotation.x = magneticTilt;

		// === Curved magnetic field lines ===
		const fieldLines = [];
		for (let i = 0; i < 6; i++) {
			const radius = 0.5 + i * 0.55;
			const curve = new THREE.EllipseCurve(0, 0, radius, radius * 0.5, 0, 2 * Math.PI, false, 0);
			const pts = curve.getPoints(80).map((p) => new THREE.Vector3(p.x, p.y, 0));
			const geo = new THREE.BufferGeometry().setFromPoints(pts);
			const mat = new THREE.LineBasicMaterial({
				color: i % 2 === 0 ? 0x5c7a99 : 0x7ea4c8,
				transparent: true, opacity: 0,
			});
			const line = new THREE.LineLoop(geo, mat);
			line.rotation.x = magneticTilt;
			pulsar.add(line);
			fieldLines.push({
				line, speed: 0.6 + i * 0.2, dir: i % 2 === 0 ? 1 : -1,
				delay: i * 0.07,
			});
		}

		// === Background starfield ===
		const starCount = MOBILE ? 350 : 900;
		const starPos = new Float32Array(starCount * 3);
		for (let i = 0; i < starCount; i++) {
			starPos[i * 3] = (Math.random() - 0.5) * 90;
			starPos[i * 3 + 1] = (Math.random() - 0.5) * 90;
			starPos[i * 3 + 2] = (Math.random() - 0.5) * 90 - 50;
		}
		const starGeo = new THREE.BufferGeometry();
		starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
		const starMat = new THREE.PointsMaterial({
			color: 0xffffff, size: 0.1, transparent: true, opacity: 0,
		});
		const stars = new THREE.Points(starGeo, starMat);
		scene.add(stars);

		// === Exploding particles ===
		const pCount = MOBILE ? 1200 : 5000;
		const pPos = new Float32Array(pCount * 3);
		const pDir = new Float32Array(pCount * 3);
		const pCol = new Float32Array(pCount * 3);
		for (let i = 0; i < pCount; i++) {
			const phi = Math.random() * Math.PI;
			const theta = Math.random() * 2 * Math.PI;
			const r = 0.2 + Math.random() * 3.0;
			pPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
			pPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
			pPos[i * 3 + 2] = r * Math.cos(phi);
			pDir[i * 3] = Math.sin(phi) * Math.cos(theta);
			pDir[i * 3 + 1] = Math.sin(phi) * Math.sin(theta);
			pDir[i * 3 + 2] = Math.cos(phi);
			const c = i % 3;
			pCol[i * 3] = c === 0 ? 1 : c === 1 ? 0.62 : 0.49;
			pCol[i * 3 + 1] = c === 0 ? 1 : c === 1 ? 0.77 : 0.77;
			pCol[i * 3 + 2] = c === 0 ? 1 : c === 1 ? 0.9 : 0.78;
		}
		const pGeo = new THREE.BufferGeometry();
		pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
		pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
		const pMat = new THREE.PointsMaterial({
			size: 0.04, transparent: true, opacity: 0,
			blending: THREE.AdditiveBlending, vertexColors: true,
		});
		const particles = new THREE.Points(pGeo, pMat);
		scene.add(particles);

		// === Expanding spherical shockwave ===
		const shockGeo = new THREE.RingGeometry(0.05, 0.08, 120);
		const shockMat = new THREE.MeshBasicMaterial({
			color: 0xffffff, transparent: true, opacity: 0,
			blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
		});
		const shockwave = new THREE.Mesh(shockGeo, shockMat);
		shockwave.rotation.x = Math.PI / 2;
		scene.add(shockwave);

		const shock2Geo = new THREE.RingGeometry(0.05, 0.07, 80);
		const shock2Mat = new THREE.MeshBasicMaterial({
			color: 0x9fc3e6, transparent: true, opacity: 0,
			blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
		});
		const shockwave2 = new THREE.Mesh(shock2Geo, shock2Mat);
		shockwave2.rotation.x = Math.PI / 2;
		scene.add(shockwave2);

		// === Screen light wash ===
		const washGeo = new THREE.PlaneGeometry(300, 300);
		const washMat = new THREE.MeshBasicMaterial({
			color: 0x9fc3e6, transparent: true, opacity: 0,
			blending: THREE.AdditiveBlending,
		});
		const lightWash = new THREE.Mesh(washGeo, washMat);
		lightWash.position.z = -8;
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
			[core, ...glowLayers, beamA, beamB, particles, shockwave, shockwave2, lightWash, stars].forEach((o) => {
				if (o && o.geometry) o.geometry.dispose();
				if (o && o.material) o.material.dispose();
			});
			[beamA.userData.glowMesh, beamB.userData.glowMesh].forEach((o) => {
				if (o && o.geometry) o.geometry.dispose();
				if (o && o.material) o.material.dispose();
			});
			fieldLines.forEach((f) => {
				if (f.line && f.line.geometry) f.line.geometry.dispose();
				if (f.line && f.line.material) f.line.material.dispose();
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

		function shake(intensity) {
			return (Math.random() - 0.5) * intensity;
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

			// === STAGE 1: 0.0-0.5 — neutron star emerges ===
			const ignite = smoothstep(0, 0.5, t);
			core.scale.setScalar(0.08 + 0.92 * ignite);
			glowLayers.forEach((g, i) => {
				g.opacity = 0.3 * ignite * (1 - i * 0.16);
				g.scale.setScalar(1 + ignite * (0.7 + i * 0.5));
			});
			core.material.color.setHex(0xffffff);

			// === STAGE 2: 0.5-2.0 — beams extend, rotation accelerates ===
			const beamEase = smoothstep(0.5, 2.0, t);
			beamA.material.opacity = beamEase;
			beamB.material.opacity = beamEase;
			beamA.userData.coreMesh.material.opacity = beamEase * 0.9;
			beamB.userData.coreMesh.material.opacity = beamEase * 0.9;

			// Rotation around Y (rotation axis) - accelerates
			const rotSpeed = 0.8 + 3.5 * beamEase;
			const rot = t * rotSpeed + beamEase * beamEase * 1.2;
			pulsar.rotation.y = rot;
			pulsar.rotation.z = Math.sin(t * 2) * 0.1 * beamEase; // slight wobble

			// Beams pulse
			const beamPulse = 0.5 + 0.5 * Math.sin(t * 16) * beamEase;
			beamA.scale.setScalar(1 + beamPulse * 0.5);
			beamB.scale.setScalar(1 + beamPulse * 0.5);
			beamA.userData.glowMesh.material.opacity = beamEase * 0.35;
			beamB.userData.glowMesh.material.opacity = beamEase * 0.35;

			// Field lines spin with magnetic axis
			fieldLines.forEach((f, i) => {
				const re = smoothstep(0.5 + f.delay, 2.0, t);
				f.line.opacity = 0.22 * re;
				f.line.rotation.y = rot * f.dir;
				f.line.rotation.z = t * 0.15 * f.dir;
			});

			// === STAGE 3: 2.0-3.0 — luminosity builds to blinding ===
			const build = smoothstep(2.0, 3.0, t);
			glowLayers.forEach((g, i) => {
				g.opacity = 0.3 * ignite * (1 - i * 0.16) + 0.9 * build * (1 - i * 0.14);
			});
			stars.material.opacity = build * 0.85;
			camera.position.set(6 - build * 0.5, 0, 14 - build * 3);
			camera.lookAt(0, 0, 0);

			// Pre-explosion particle drift
			if (t < 3.0) {
				particles.rotation.y = t * 0.02;
				particles.rotation.x = t * 0.01;
			}

			// === STAGE 4: 3.0-3.7 — THE EXPLOSION ===
			if (t >= 3.0 && t < 3.7) {
				const b = (t - 3.0) / 0.7;
				const be = easeInOutCubic(b);

				// Beams expand and dissolve into particles
				beamA.scale.setScalar(1 + be * 3);
				beamB.scale.setScalar(1 + be * 3);
				beamA.material.opacity = beamEase * (1 - be);
				beamB.material.opacity = beamEase * (1 - be);
				beamA.userData.glowMesh.material.opacity = beamEase * (1 - be) * 0.35;
				beamB.userData.glowMesh.material.opacity = beamEase * (1 - be) * 0.35;

				// Dual shockwaves
				shockwave.scale.setScalar(1 + be * 700);
				shockwave.opacity = 0.9 * (1 - be * 0.7);
				shockwave2.scale.setScalar(1 + be * 450);
				shockwave2.opacity = 0.8 * (1 - be * 0.6);

				// Violent particle explosion outward
				for (let i = 0; i < pCount; i++) {
					const push = 0.1 + be * 5.0;
					pPos[i * 3] += pDir[i * 3] * push;
					pPos[i * 3 + 1] += pDir[i * 3 + 1] * push;
					pPos[i * 3 + 2] += pDir[i * 3 + 2] * push;
				}
				pGeo.attributes.position.needsUpdate = true;
				particles.opacity = 0.5 + 0.5 * Math.sin(b * Math.PI);

				// Camera slams forward through particles
				const explShake = Math.sin(t * 60) * be * 0.6;
				camera.position.set(6 + explShake * 2, explShake * 2, 14 - be * 8);
				camera.lookAt(0, 0, 0);

				// Core goes blinding then dissolves
				core.scale.setScalar(1 + be * 8);
				core.material.color.setHex(0xffffff);
				core.material.opacity = 1 - be * 0.8;

				lightWash.opacity = be * 0.45;
			}

			// === STAGE 5: 3.7-4.0 — particles fade, website emerges ===
			if (t >= 3.7) {
				const d = smoothstep(3.7, 4.0, t);

				// Peak flash then settle
				lightWash.opacity = Math.max(0, lightWash.opacity - d * 0.8);
				lightWash.material.color.setHSL(0.58, 0.9, 0.9 - d * 0.3);

				// Fade explosion elements
				particles.opacity = Math.max(0, particles.opacity * (1 - d * 1.2));
				shockwave.opacity = Math.max(0, shockwave.opacity * (1 - d));
				shockwave2.opacity = Math.max(0, shockwave2.opacity * (1 - d));
				beamA.material.opacity = Math.max(0, beamA.material.opacity * (1 - d));
				beamB.material.opacity = Math.max(0, beamB.material.opacity * (1 - d));
				beamA.userData.glowMesh.material.opacity = Math.max(0, beamA.userData.glowMesh.material.opacity * (1 - d));
				beamB.userData.glowMesh.material.opacity = Math.max(0, beamB.userData.glowMesh.material.opacity * (1 - d));
				fieldLines.forEach((f) => {
					f.line.opacity = Math.max(0, f.line.opacity * (1 - d));
				});
				stars.material.opacity = Math.max(0, stars.material.opacity * (1 - d));
				glowLayers.forEach((g) => {
					g.opacity = Math.max(0, g.opacity * (1 - d));
				});

				// Core dissolves
				core.material.opacity = Math.max(0, 1 - d * 1.5);
				core.scale.setScalar(8 - d * 7);

				// Camera settles
				camera.position.set(6 - d * 0.5, 0, 14 - d * 2);
				camera.lookAt(0, 0, 0);
			}

			renderer.render(scene, camera);
			requestAnimationFrame(animate);
		}

		requestAnimationFrame(animate);
	}
})();
