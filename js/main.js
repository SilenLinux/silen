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
	const INTRO_DURATION = 4.6;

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
				// WebGL failed to load: keep CSS fallback visible until duration ends
				setTimeout(finishIntro, INTRO_DURATION * 1000);
			});
	} else {
		// Reduced motion or no WebGL: show CSS fallback, then finish after duration.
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
		renderer.setClearColor(0x020305, 1);

		const scene = new THREE.Scene();
		const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 200);
		camera.position.set(0, 0, 16);

		// Neutron star core (tiny, blinding white)
		const core = new THREE.Mesh(
			new THREE.SphereGeometry(0.08, 32, 32),
			new THREE.MeshBasicMaterial({ color: 0xffffff })
		);
		scene.add(core);

		// Core glare layers (chromatic light bleed)
		const glareLayers = [];
		for (let i = 0; i < 4; i++) {
			const g = new THREE.Mesh(
				new THREE.SphereGeometry(0.6 + i * 0.9, 64, 64),
				new THREE.MeshBasicMaterial({
					color: 0x9fc3e6,
					transparent: true,
					opacity: 0,
					blending: THREE.AdditiveBlending,
				})
			);
			scene.add(g);
			glareLayers.push(g);
		}

		// Central flare (horizontal light streak)
		const flareGeo = new THREE.PlaneGeometry(12, 0.12);
		const flareMat = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			transparent: true,
			opacity: 0,
			blending: THREE.AdditiveBlending,
		});
		const flareH = new THREE.Mesh(flareGeo, flareMat);
		const flareV = new THREE.Mesh(flareGeo, flareMat);
		flareV.rotation.z = Math.PI / 2;
		scene.add(flareH, flareV);

		// Two opposing radiation beams (pulsar jets)
		const beamGeo = new THREE.CylinderGeometry(0.012, 0.012, 14, 12);
		const beamMat = new THREE.MeshBasicMaterial({
			color: 0x9fc3e6,
			transparent: true,
			opacity: 0,
			blending: THREE.AdditiveBlending,
		});
		const beamA = new THREE.Mesh(beamGeo, beamMat);
		const beamB = new THREE.Mesh(beamGeo, beamMat);
		beamB.rotation.z = Math.PI / 2;
		scene.add(beamA, beamB);

		// Magnetic field rings (tilted, rotating)
		const rings = [];
		for (let i = 0; i < 5; i++) {
			const radius = 1.2 + i * 0.95;
			const curve = new THREE.EllipseCurve(0, 0, radius, radius * 0.5, 0, 2 * Math.PI, false, 0);
			const pts = curve.getPoints(80).map((p) => new THREE.Vector3(p.x, p.y, 0));
			const geo = new THREE.BufferGeometry().setFromPoints(pts);
			const mat = new THREE.LineBasicMaterial({
				color: 0x5c7a99,
				transparent: true,
				opacity: 0,
			});
			const line = new THREE.LineLoop(geo, mat);
			line.rotation.x = Math.PI / 2 + (i * 0.25);
			line.rotation.z = (i * Math.PI) / 4;
			scene.add(line);
			rings.push({ line, baseZ: line.rotation.z, speed: 0.6 + i * 0.3, delay: i * 0.12 });
		}

		// Background starfield (depth, slowly drifting)
		const starCount = MOBILE ? 300 : 700;
		const starPos = new Float32Array(starCount * 3);
		const starZ = new Float32Array(starCount);
		for (let i = 0; i < starCount; i++) {
			starPos[i * 3] = (Math.random() - 0.5) * 50;
			starPos[i * 3 + 1] = (Math.random() - 0.5) * 50;
			starPos[i * 3 + 2] = (Math.random() - 0.5) * 50 - 30;
			starZ[i] = starPos[i * 3 + 2];
		}
		const starGeo = new THREE.BufferGeometry();
		starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
		const starMat = new THREE.PointsMaterial({
			color: 0xffffff,
			size: 0.08,
			transparent: true,
			opacity: 0,
		});
		const stars = new THREE.Points(starGeo, starMat);
		scene.add(stars);

		// Exploding particles (violent burst)
		const pCount = MOBILE ? 900 : 2400;
		const pPos = new Float32Array(pCount * 3);
		const pDir = new Float32Array(pCount * 3);
		const pLife = new Float32Array(pCount);
		for (let i = 0; i < pCount; i++) {
			const phi = Math.random() * Math.PI;
			const theta = Math.random() * 2 * Math.PI;
			const r = 0.3 + Math.random() * 2.5;
			pPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
			pPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
			pPos[i * 3 + 2] = r * Math.cos(phi);
			pDir[i * 3] = Math.sin(phi) * Math.cos(theta);
			pDir[i * 3 + 1] = Math.sin(phi) * Math.sin(theta);
			pDir[i * 3 + 2] = Math.cos(phi);
			pLife[i] = 0.7 + Math.random() * 0.6;
		}
		const pGeo = new THREE.BufferGeometry();
		pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
		const pMat = new THREE.PointsMaterial({
			color: 0x9fc3e6,
			size: 0.04,
			transparent: true,
			opacity: 0,
			blending: THREE.AdditiveBlending,
		});
		const particles = new THREE.Points(pGeo, pMat);
		scene.add(particles);

		// Expanding shockwave ring (fills screen)
		const shockGeo = new THREE.RingGeometry(0.05, 0.07, 96);
		const shockMat = new THREE.MeshBasicMaterial({
			color: 0x9fc3e6,
			transparent: true,
			opacity: 0,
			blending: THREE.AdditiveBlending,
			side: THREE.DoubleSide,
		});
		const shockwave = new THREE.Mesh(shockGeo, shockMat);
		shockwave.rotation.x = Math.PI / 2;
		scene.add(shockwave);

		// Secondary burst ring (white, faster)
		const shock2Geo = new THREE.RingGeometry(0.05, 0.06, 64);
		const shock2Mat = new THREE.MeshBasicMaterial({
			color: 0xffffff,
			transparent: true,
			opacity: 0,
			blending: THREE.AdditiveBlending,
			side: THREE.DoubleSide,
		});
		const shockwave2 = new THREE.Mesh(shock2Geo, shock2Mat);
		shockwave2.rotation.x = Math.PI / 2;
		scene.add(shockwave2);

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
			[core, ...glareLayers, flareH, flareV, beamA, beamB, particles, shockwave, shockwave2, stars].forEach((o) => {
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

		// Random shake offset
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

			// === 0.0-0.6: neutron star ignites ===
			const ignite = smoothstep(0, 0.6, t);
			core.scale.setScalar(0.1 + 0.9 * ignite);
			glareLayers.forEach((g, i) => {
				g.opacity = 0.5 * ignite * (1 - i * 0.18);
				g.scale.setScalar(1 + ignite * (0.5 + i * 0.4));
			});
			flareH.opacity = 0.4 * ignite;
			flareV.opacity = 0.4 * ignite;
			core.material.color.setHex(0xffffff);

			// === 0.6-1.8: shaking, beams emerge, accelerate ===
			const shakeOn = t > 0.6;
			const shakeAmt = Math.min((t - 0.6) / 1.2, 1) * 0.18;
			if (shakeOn) {
				// Core jitters
				core.position.set(shake(shakeAmt), shake(shakeAmt), 0);
				// Camera shakes
				camera.position.set(shake(shakeAmt), shake(shakeAmt), 16);
			}

			const beamEase = smoothstep(0.6, 1.8, t);
			beamA.opacity = beamEase;
			beamB.opacity = beamEase;
			const rotSpeed = 1.2 + 4.5 * beamEase;
			const rot = t * rotSpeed + beamEase * beamEase * 1.2;
			beamA.rotation.y = rot;
			beamA.rotation.z = rot * 0.3 + Math.sin(t * 3) * 0.1;
			beamB.rotation.y = -rot;
			beamB.rotation.z = -rot * 0.3 - Math.sin(t * 3) * 0.1;

			// Beams pulse with shake
			const beamPulse = 0.5 + 0.5 * Math.sin(t * 12) * beamEase;
			beamA.scale.setScalar(1 + beamPulse * 0.4);
			beamB.scale.setScalar(1 + beamPulse * 0.4);

			// Magnetic rings appear + rotate faster
			rings.forEach((r, i) => {
				const re = smoothstep(0.6 + r.delay, 1.8, t);
				r.line.opacity = 0.3 * re;
				r.line.rotation.z = r.baseZ + t * r.speed;
				r.line.rotation.y = t * 0.2 * (i + 1);
			});

			// === 1.8-2.8: luminosity builds violently ===
			const build = smoothstep(1.8, 2.8, t);
			glareLayers.forEach((g, i) => {
				g.opacity = 0.5 * ignite * (1 - i * 0.18) + 0.9 * build * (1 - i * 0.15);
			});
			flareH.opacity = 0.4 * ignite + 0.95 * build;
			flareV.opacity = 0.4 * ignite + 0.95 * build;
			stars.material.opacity = build * 0.85;
			camera.position.z = 16 - build * 3;

			// Slow spin before burst
			if (t < 2.8) {
				particles.rotation.y = t * 0.02;
				particles.rotation.x = t * 0.01;
			}

			// === 2.8-3.4: THE EXPLOSION ===
			if (t >= 2.8 && t < 3.4) {
				const b = (t - 2.8) / 0.6;
				const be = easeInOutCubic(b);
				// Massive shockwave fills screen
				shockwave.scale.setScalar(1 + be * 520);
				shockwave.opacity = 0.9 * (1 - be * 0.7);
				shockwave2.scale.setScalar(1 + be * 340);
				shockwave2.opacity = 0.8 * (1 - be * 0.6);

				// Violent particle explosion outward
				for (let i = 0; i < pCount; i++) {
					const push = 0.15 + be * 3.2;
					pPos[i * 3] += pDir[i * 3] * push;
					pPos[i * 3 + 1] += pDir[i * 3 + 1] * push;
					pPos[i * 3 + 2] += pDir[i * 3 + 2] * push;
				}
				pGeo.attributes.position.needsUpdate = true;
				particles.opacity = 0.6 + 0.5 * Math.sin(b * Math.PI);

				// Intense camera shake during explosion
				const explShake = Math.sin(t * 40) * be * 0.35;
				camera.position.set(explShake, explShake, 13 - be * 4);

				// Core blinding white then expands
				core.scale.setScalar(1 + be * 3);
				core.material.color.setHex(0xffffff);
			}

			// === 3.4-4.6: light washes over screen, settles into homepage ===
			if (t >= 3.4) {
				const d = smoothstep(3.4, 4.6, t);
				// Fade out explosion elements
				particles.opacity = (1 - d) * 0.9;
				shockwave.opacity = Math.max(0, shockwave.opacity * (1 - d));
				shockwave2.opacity = Math.max(0, shockwave2.opacity * (1 - d));
				beamA.opacity = beamEase * (1 - d);
				beamB.opacity = beamEase * (1 - d);
				rings.forEach((r) => {
					r.line.opacity = 0.3 * (1 - d);
				});
				stars.material.opacity = (1 - d) * 0.85;
				glareLayers.forEach((g) => {
					g.opacity *= (1 - d * 0.9);
				});
				flareH.opacity = (0.4 * ignite + 0.95 * build) * (1 - d * 0.95);
				flareV.opacity = (0.4 * ignite + 0.95 * build) * (1 - d * 0.95);

				// Residual glow settles
				core.scale.setScalar(4 - d * 3.5);
				core.material.color.setHex(0x9fc3e6);
				core.opacity = 1 - d;

				// Camera pulls back smoothly, shake ends
				camera.position.set(0, 0, 16 - d * 2);
			}

			renderer.render(scene, camera);
			requestAnimationFrame(animate);
		}

		requestAnimationFrame(animate);
	}
})();
