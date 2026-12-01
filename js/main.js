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
	const INTRO_DURATION = 6.0;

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
			.then((THREE) => runFirstLight(THREE, introCanvas, introEl, finishIntro))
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

	function runFirstLight(THREE, canvas, introEl, onFinish) {
		let width = window.innerWidth;
		let height = window.innerHeight;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);

		const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
		renderer.setSize(width, height);
		renderer.setPixelRatio(dpr);
		renderer.setClearColor(0x010204, 1);

		const scene = new THREE.Scene();
		const camera = new THREE.PerspectiveCamera(70, width / height, 0.1, 300);
		camera.position.set(0, 0, 22);

		// === Neutron star core ===
		const core = new THREE.Mesh(
			new THREE.SphereGeometry(0.06, 40, 40),
			new THREE.MeshBasicMaterial({ color: 0xffffff })
		);
		scene.add(core);

		// Chromatic glare layers (RGB split light bleed)
		const glareLayers = [];
		for (let i = 0; i < 6; i++) {
			const g = new THREE.Mesh(
				new THREE.SphereGeometry(0.5 + i * 1.1, 80, 80),
				new THREE.MeshBasicMaterial({
					color: i % 3 === 0 ? 0xffffff : i % 3 === 1 ? 0x9fc3e6 : 0x7ea4c8,
					transparent: true,
					opacity: 0,
					blending: THREE.AdditiveBlending,
				})
			);
			scene.add(g);
			glareLayers.push(g);
		}

		// Central cross flare (horizontal + vertical light streaks)
		const flareGeo = new THREE.PlaneGeometry(18, 0.08);
		const flareMat = (c) => new THREE.MeshBasicMaterial({
			color: c,
			transparent: true,
			opacity: 0,
			blending: THREE.AdditiveBlending,
		});
		const flareH = new THREE.Mesh(flareGeo, flareMat(0xffffff));
		const flareV = new THREE.Mesh(flareGeo, flareMat(0xffffff));
		flareV.rotation.z = Math.PI / 2;
		scene.add(flareH, flareV);

		// Diagonal flare streaks
		const flareD1 = new THREE.Mesh(flareGeo, flareMat(0x9fc3e6));
		const flareD2 = new THREE.Mesh(flareGeo, flareMat(0x7ea4c8));
		flareD1.rotation.z = Math.PI / 4;
		flareD2.rotation.z = -Math.PI / 4;
		scene.add(flareD1, flareD2);

		// === Pulsar radiation beams (chromatic, opposing) ===
		const beamGeo = new THREE.CylinderGeometry(0.008, 0.008, 24, 14);
		const beamMat = (c) => new THREE.MeshBasicMaterial({
			color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
		});
		const beams = [];
		for (let i = 0; i < 4; i++) {
			const b = new THREE.Mesh(beamGeo, beamMat(i === 0 ? 0xffffff : i === 1 ? 0x9fc3e6 : i === 2 ? 0x7ea4c8 : 0x5c7a99));
			scene.add(b);
			beams.push(b);
		}
		// Initial orientations: two opposing pairs, tilted
		beams[0].rotation.z = Math.PI / 2;
		beams[1].rotation.x = Math.PI / 2;
		beams[2].rotation.set(Math.PI / 2, Math.PI / 6, 0);
		beams[3].rotation.set(Math.PI / 2, -Math.PI / 6, 0);

		// === Magnetic field rings (many, tilted, counter-rotating) ===
		const rings = [];
		for (let i = 0; i < 8; i++) {
			const radius = 0.9 + i * 0.85;
			const curve = new THREE.EllipseCurve(0, 0, radius, radius * 0.55, 0, 2 * Math.PI, false, 0);
			const pts = curve.getPoints(96).map((p) => new THREE.Vector3(p.x, p.y, 0));
			const geo = new THREE.BufferGeometry().setFromPoints(pts);
			const mat = new THREE.LineBasicMaterial({
				color: i % 2 === 0 ? 0x5c7a99 : 0x9fc3e6,
				transparent: true, opacity: 0,
			});
			const line = new THREE.LineLoop(geo, mat);
			line.rotation.x = Math.PI / 2 + (i * 0.18);
			line.rotation.z = (i * Math.PI) / 5;
			scene.add(line);
			rings.push({
				line, baseZ: line.rotation.z, baseX: line.rotation.x,
				speed: 0.5 + i * 0.28, dir: i % 2 === 0 ? 1 : -1,
				delay: i * 0.09,
			});
		}

		// === Background starfield (deep parallax) ===
		const starCount = MOBILE ? 400 : 1000;
		const starPos = new Float32Array(starCount * 3);
		for (let i = 0; i < starCount; i++) {
			starPos[i * 3] = (Math.random() - 0.5) * 70;
			starPos[i * 3 + 1] = (Math.random() - 0.5) * 70;
			starPos[i * 3 + 2] = (Math.random() - 0.5) * 70 - 40;
		}
		const starGeo = new THREE.BufferGeometry();
		starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
		const starMat = new THREE.PointsMaterial({
			color: 0xffffff, size: 0.09, transparent: true, opacity: 0,
		});
		const stars = new THREE.Points(starGeo, starMat);
		scene.add(stars);

		// === Exploding particles (violent, massive count) ===
		const pCount = MOBILE ? 1500 : 6000;
		const pPos = new Float32Array(pCount * 3);
		const pDir = new Float32Array(pCount * 3);
		const pCol = new Float32Array(pCount * 3);
		for (let i = 0; i < pCount; i++) {
			const phi = Math.random() * Math.PI;
			const theta = Math.random() * 2 * Math.PI;
			const r = 0.25 + Math.random() * 3.5;
			pPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
			pPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
			pPos[i * 3 + 2] = r * Math.cos(phi);
			pDir[i * 3] = Math.sin(phi) * Math.cos(theta);
			pDir[i * 3 + 1] = Math.sin(phi) * Math.sin(theta);
			pDir[i * 3 + 2] = Math.cos(phi);
			// Chromatic particle colors
			const c = i % 3;
			pCol[i * 3] = c === 0 ? 1 : c === 1 ? 0.62 : 0.49;
			pCol[i * 3 + 1] = c === 0 ? 1 : c === 1 ? 0.77 : 0.77;
			pCol[i * 3 + 2] = c === 0 ? 1 : c === 1 ? 0.9 : 0.78;
		}
		const pGeo = new THREE.BufferGeometry();
		pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
		pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
		const pMat = new THREE.PointsMaterial({
			size: 0.035, transparent: true, opacity: 0,
			blending: THREE.AdditiveBlending, vertexColors: true,
		});
		const particles = new THREE.Points(pGeo, pMat);
		scene.add(particles);

		// === Multiple expanding shockwave rings ===
		const shockwaves = [];
		for (let i = 0; i < 4; i++) {
			const geo = new THREE.RingGeometry(0.04, 0.06, 120);
			const mat = new THREE.MeshBasicMaterial({
				color: i === 0 ? 0xffffff : i === 1 ? 0x9fc3e6 : i === 2 ? 0x7ea4c8 : 0x5c7a99,
				transparent: true, opacity: 0, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
			});
			const sw = new THREE.Mesh(geo, mat);
			sw.rotation.x = Math.PI / 2;
			scene.add(sw);
			shockwaves.push({ mesh: sw, speed: 1.0 + i * 0.5, delay: i * 0.06 });
		}

		// === Screen-filling light wash (covers everything at peak) ===
		const washGeo = new THREE.PlaneGeometry(200, 200);
		const washMat = new THREE.MeshBasicMaterial({
			color: 0x9fc3e6, transparent: true, opacity: 0,
			blending: THREE.AdditiveBlending,
		});
		const lightWash = new THREE.Mesh(washGeo, washMat);
		lightWash.position.z = -5;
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
			[core, ...glareLayers, flareH, flareV, flareD1, flareD2, ...beams, particles, lightWash, ...shockwaves.map(s => s.mesh), stars].forEach((o) => {
				if (o && o.geometry) o.geometry.dispose();
				if (o && o.material) o.material.dispose();
			});
			rings.forEach((r) => {
				if (r.line && r.line.geometry) r.line.geometry.dispose();
				if (r.line && r.line.material) r.line.material.dispose();
			});
			renderer.dispose();
		}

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

			// === STAGE 1: 0.0-0.8 — neutron star ignites ===
			const ignite = smoothstep(0, 0.8, t);
			core.scale.setScalar(0.05 + 0.95 * ignite);
			glareLayers.forEach((g, i) => {
				g.opacity = 0.35 * ignite * (1 - i * 0.14);
				g.scale.setScalar(1 + ignite * (0.6 + i * 0.5));
			});
			flareH.opacity = 0.3 * ignite;
			flareV.opacity = 0.3 * ignite;
			flareD1.opacity = 0.2 * ignite;
			flareD2.opacity = 0.2 * ignite;
			core.material.color.setHex(0xffffff);

			// === STAGE 2: 0.8-2.2 — shaking, beams emerge, accelerate ===
			const shakeOn = t > 0.8;
			const shakeBase = Math.min((t - 0.8) / 1.4, 1);
			const shakeAmt = shakeBase * 0.22;
			if (shakeOn) {
				core.position.set(shake(shakeAmt), shake(shakeAmt), 0);
				camera.position.set(shake(shakeAmt * 0.8), shake(shakeAmt * 0.8), 22);
			}

			const beamEase = smoothstep(0.8, 2.2, t);
			beams.forEach((b, i) => {
				b.opacity = beamEase * (1 - i * 0.12);
			});
			const rotSpeed = 1.0 + 5.0 * beamEase;
			const rot = t * rotSpeed + beamEase * beamEase * 1.5;
			beams[0].rotation.y = rot;
			beams[0].rotation.z = rot * 0.35 + Math.sin(t * 4) * 0.15;
			beams[1].rotation.x = rot;
			beams[1].rotation.z = -rot * 0.35 - Math.sin(t * 4) * 0.15;
			beams[2].rotation.y = -rot * 0.7;
			beams[2].rotation.z = rot * 0.5;
			beams[3].rotation.y = rot * 0.7;
			beams[3].rotation.z = -rot * 0.5;

			// Beams pulse violently
			const beamPulse = 0.4 + 0.6 * Math.sin(t * 14) * beamEase;
			beams.forEach((b) => {
				b.scale.setScalar(1 + beamPulse * 0.6);
			});

			// Magnetic rings appear, spin faster, counter-rotate
			rings.forEach((r, i) => {
				const re = smoothstep(0.8 + r.delay, 2.2, t);
				r.line.opacity = 0.25 * re;
				r.line.rotation.z = r.baseZ + t * r.speed * r.dir;
				r.line.rotation.x = r.baseX + t * 0.12 * r.dir;
			});

			// === STAGE 3: 2.2-3.6 — luminosity builds to blinding ===
			const build = smoothstep(2.2, 3.6, t);
			glareLayers.forEach((g, i) => {
				g.opacity = 0.35 * ignite * (1 - i * 0.14) + 0.95 * build * (1 - i * 0.12);
			});
			flareH.opacity = 0.3 * ignite + 0.98 * build;
			flareV.opacity = 0.3 * ignite + 0.98 * build;
			flareD1.opacity = 0.2 * ignite + 0.85 * build;
			flareD2.opacity = 0.2 * ignite + 0.85 * build;
			stars.material.opacity = build * 0.9;
			camera.position.z = 22 - build * 6;

			// Pre-explosion spin
			if (t < 3.6) {
				particles.rotation.y = t * 0.025;
				particles.rotation.x = t * 0.012;
			}

			// === STAGE 4: 3.6-4.4 — THE CATACLYSMIC EXPLOSION ===
			if (t >= 3.6 && t < 4.4) {
				const b = (t - 3.6) / 0.8;
				const be = easeInOutCubic(b);

				// Multiple shockwaves expanding at different speeds
				shockwaves.forEach((sw, i) => {
					const sb = Math.min((b - i * 0.1) / 0.8, 1);
					if (sb > 0) {
						const sbe = easeInOutCubic(sb);
						sw.mesh.scale.setScalar(1 + sbe * 600 * (1 + i * 0.3));
						sw.mesh.opacity = 0.95 * (1 - sbe * 0.6);
					}
				});

				// Violent particle explosion outward
				for (let i = 0; i < pCount; i++) {
					const push = 0.12 + be * 4.5;
					pPos[i * 3] += pDir[i * 3] * push;
					pPos[i * 3 + 1] += pDir[i * 3 + 1] * push;
					pPos[i * 3 + 2] += pDir[i * 3 + 2] * push;
				}
				pGeo.attributes.position.needsUpdate = true;
				particles.opacity = 0.5 + 0.6 * Math.sin(b * Math.PI);

				// Intense camera shake during explosion
				const explShake = Math.sin(t * 50) * be * 0.5;
				camera.position.set(explShake * 2, explShake * 2, 16 - be * 8);

				// Core goes blinding white then expands huge
				core.scale.setScalar(1 + be * 6);
				core.material.color.setHex(0xffffff);
				core.material.opacity = 1;

				// Light wash begins filling screen
				lightWash.opacity = be * 0.5;
			}

			// === STAGE 5: 4.4-6.0 — light washes over everything, settles into homepage ===
			if (t >= 4.4) {
				const d = smoothstep(4.4, 6.0, t);

				// Blinding white-blue screen flash at peak of wash
				const flash = Math.min((t - 4.4) / 0.5, 1);
				lightWash.opacity = 0.5 + flash * 0.7 + (1 - d) * 0.6;
				lightWash.material.color.setHSL(0.58, 0.9, 0.95 - d * 0.4);

				// Fade out explosion elements
				particles.opacity = (1 - d) * 1.0;
				shockwaves.forEach((sw) => {
					sw.mesh.opacity = Math.max(0, sw.mesh.opacity * (1 - d));
				});
				beams.forEach((b) => {
					b.opacity = beamEase * (1 - d);
				});
				rings.forEach((r) => {
					r.line.opacity = 0.25 * (1 - d);
				});
				stars.material.opacity = (1 - d) * 0.9;
				glareLayers.forEach((g) => {
					g.opacity *= (1 - d * 0.85);
				});
				flareH.opacity = (0.3 * ignite + 0.98 * build) * (1 - d * 0.9);
				flareV.opacity = (0.3 * ignite + 0.98 * build) * (1 - d * 0.9);
				flareD1.opacity = (0.2 * ignite + 0.85 * build) * (1 - d * 0.9);
				flareD2.opacity = (0.2 * ignite + 0.85 * build) * (1 - d * 0.9);

				// Residual glow settles
				core.scale.setScalar(8 - d * 7);
				core.material.color.setHex(0x9fc3e6);
				core.material.opacity = 1 - d;
				core.position.set(0, 0, 0);

				// Camera pulls back smoothly, shake ends
				camera.position.set(0, 0, 22 - d * 4);
			}

			renderer.render(scene, camera);
			requestAnimationFrame(animate);
		}

		requestAnimationFrame(animate);
	}
})();
