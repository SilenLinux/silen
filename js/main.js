import * as THREE from './vendor/three.module.js';

(() => {
	const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const MOBILE = window.innerWidth < 768;
	const INTRO_SEEN = sessionStorage.getItem('silen_intro_seen') === '1';

	// --- Elements ---
	const introEl = document.getElementById('intro');
	const introCanvas = document.getElementById('intro-canvas');
	const introSkip = document.getElementById('intro-skip');
	const nav = document.getElementById('nav');
	const navLinks = document.getElementById('nav-links');
	const navToggle = document.getElementById('nav-toggle');
	const heroContent = document.getElementById('hero-content');
	const body = document.body;

	// --- Navigation (fixed) ---
	// Bug was: inline style="display: none" set on link click overrode CSS display:flex on desktop.
	// Use a class-based toggle instead so desktop links always remain visible.

	function initNav() {
		let menuOpen = false;

		if (navToggle && navLinks) {
			navToggle.addEventListener('click', () => {
				menuOpen = !menuOpen;
				navLinks.classList.toggle('nav-open', menuOpen);
				navToggle.setAttribute('aria-expanded', String(menuOpen));
			});

			// Closing the mobile menu on link click must not touch inline display.
			navLinks.querySelectorAll('a').forEach((a) => {
				a.addEventListener('click', () => {
					menuOpen = false;
					navLinks.classList.remove('nav-open');
				});
			});
		}

		// Sticky tint + active section highlighting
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
			if (y > 40) {
				nav.style.background = 'rgba(4, 6, 10, 0.85)';
				nav.style.borderBottomColor = 'var(--line)';
			} else {
				nav.style.background = 'rgba(4, 6, 10, 0.6)';
				nav.style.borderBottomColor = 'var(--line-dim)';
			}
			ticking = false;
		}
		window.addEventListener('scroll', () => {
			if (!ticking) {
				window.requestAnimationFrame(updateNav);
				ticking = true;
			}
		});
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

	// --- Reveals (scroll-based) ---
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
					const y = window.scrollY;
					starsEl.style.transform = `translate3d(0, ${y * 0.12}px, 0)`;
					scrollTicking = false;
				});
				scrollTicking = true;
			}
		},
		{ passive: true }
	);

	// --- First Light intro ---
	const INTRO_DURATION = 3.2;

	function hasWebGL() {
		try {
			const c = document.createElement('canvas');
			return !!(c.getContext('webgl') || c.getContext('experimental-webgl'));
		} catch (e) {
			return false;
		}
	}

	const SUPPORTS_WEBGL = hasWebGL();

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

	if (INTRO_SEEN || REDUCED || !SUPPORTS_WEBGL || !introEl || !introCanvas) {
		skipIntro();
	} else {
		body.style.overflow = 'hidden';
		runFirstLight(introCanvas, introEl, introSkip, finishIntro, skipIntro);
	}

	function runFirstLight(canvas, introEl, skipBtn, onFinish, onSkip) {
		let width = window.innerWidth;
		let height = window.innerHeight;
		const dpr = Math.min(window.devicePixelRatio || 1, 2);

		const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
		renderer.setSize(width, height);
		renderer.setPixelRatio(dpr);
		renderer.setClearColor(0x020305, 1);

		const scene = new THREE.Scene();
		const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 200);
		camera.position.set(0, 0, 14);

		// Neutron star core
		const core = new THREE.Mesh(
			new THREE.SphereGeometry(0.12, 24, 24),
			new THREE.MeshBasicMaterial({ color: 0xffffff })
		);
		scene.add(core);

		// Inner glow
		const innerGlow = new THREE.Mesh(
			new THREE.SphereGeometry(0.9, 64, 64),
			new THREE.MeshBasicMaterial({
				color: 0x9fc3e6,
				transparent: true,
				opacity: 0,
				blending: THREE.AdditiveBlending,
			})
		);
		scene.add(innerGlow);

		// Outer glow
		const outerGlow = new THREE.Mesh(
			new THREE.SphereGeometry(2.4, 64, 64),
			new THREE.MeshBasicMaterial({
				color: 0x7ea4c8,
				transparent: true,
				opacity: 0,
				blending: THREE.AdditiveBlending,
			})
		);
		scene.add(outerGlow);

		// Two opposing radiation beams
		const beamGeo = new THREE.CylinderGeometry(0.015, 0.015, 9, 10);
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

		// Magnetic field rings
		const rings = [];
		for (let i = 0; i < 3; i++) {
			const radius = 1.5 + i * 1.15;
			const curve = new THREE.EllipseCurve(0, 0, radius, radius * 0.45, 0, 2 * Math.PI, false, 0);
			const pts = curve.getPoints(64).map((p) => new THREE.Vector3(p.x, p.y, 0));
			const geo = new THREE.BufferGeometry().setFromPoints(pts);
			const mat = new THREE.LineBasicMaterial({
				color: 0x5c7a99,
				transparent: true,
				opacity: 0,
			});
			const line = new THREE.LineLoop(geo, mat);
			line.rotation.x = Math.PI / 2;
			line.rotation.z = (i * Math.PI) / 3;
			scene.add(line);
			rings.push({ line, baseZ: line.rotation.z, speed: 0.5 + i * 0.25, delay: i * 0.18 });
		}

		// Background starfield (depth)
		const starCount = MOBILE ? 250 : 500;
		const starPos = new Float32Array(starCount * 3);
		for (let i = 0; i < starCount; i++) {
			starPos[i * 3] = (Math.random() - 0.5) * 40;
			starPos[i * 3 + 1] = (Math.random() - 0.5) * 40;
			starPos[i * 3 + 2] = (Math.random() - 0.5) * 40 - 25;
		}
		const starGeo = new THREE.BufferGeometry();
		starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
		const starMat = new THREE.PointsMaterial({
			color: 0xffffff,
			size: 0.07,
			transparent: true,
			opacity: 0,
		});
		const stars = new THREE.Points(starGeo, starMat);
		scene.add(stars);

		// Exploding particles
		const pCount = MOBILE ? 700 : 1600;
		const pPos = new Float32Array(pCount * 3);
		const pVel = new Float32Array(pCount * 3);
		const pDir = new Float32Array(pCount * 3);
		for (let i = 0; i < pCount; i++) {
			const phi = Math.random() * Math.PI;
			const theta = Math.random() * 2 * Math.PI;
			const r = 0.35 + Math.random() * 2.2;
			pPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
			pPos[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
			pPos[i * 3 + 2] = r * Math.cos(phi);
			pDir[i * 3] = Math.sin(phi) * Math.cos(theta);
			pDir[i * 3 + 1] = Math.sin(phi) * Math.sin(theta);
			pDir[i * 3 + 2] = Math.cos(phi);
			pVel[i * 3] = (Math.random() - 0.5) * 0.015;
			pVel[i * 3 + 1] = (Math.random() - 0.5) * 0.015;
			pVel[i * 3 + 2] = (Math.random() - 0.5) * 0.015;
		}
		const pGeo = new THREE.BufferGeometry();
		pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
		const pMat = new THREE.PointsMaterial({
			color: 0x9fc3e6,
			size: 0.03,
			transparent: true,
			opacity: 0,
			blending: THREE.AdditiveBlending,
		});
		const particles = new THREE.Points(pGeo, pMat);
		scene.add(particles);

		// Expanding shockwave ring
		const shockGeo = new THREE.RingGeometry(0.05, 0.07, 64);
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

		// Resize handler
		function onResize() {
			width = window.innerWidth;
			height = window.innerHeight;
			camera.aspect = width / height;
			camera.updateProjectionMatrix();
			renderer.setSize(width, height);
		}
		window.addEventListener('resize', onResize);

		let started = false;
		let destroyed = false;
		let skipRequested = false;

		function dispose() {
			if (destroyed) return;
			destroyed = true;
			window.removeEventListener('resize', onResize);
			skipBtn.removeEventListener('click', handleSkip);
			[core, innerGlow, outerGlow, beamA, beamB, particles, shockwave, stars].forEach((o) => {
				if (o && o.geometry) o.geometry.dispose();
				if (o && o.material) o.material.dispose();
			});
			rings.forEach((r) => {
				if (r.line && r.line.geometry) r.line.geometry.dispose();
				if (r.line && r.line.material) r.line.material.dispose();
			});
			renderer.dispose();
		}

		function handleSkip() {
			skipRequested = true;
			onSkip();
			dispose();
		}
		skipBtn.addEventListener('click', handleSkip);

		function easeInOutCubic(t) {
			return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
		}

		function smoothstep(lo, hi, t) {
			const x = Math.max(0, Math.min(1, (t - lo) / (hi - lo)));
			return x * x * (3 - 2 * x);
		}

		function animate(now) {
			if (destroyed) return;
			if (!started) {
				started = true;
				render(now);
				requestAnimationFrame(animate);
				return;
			}

			const t = (now - startTime) / 1000;
			if (t >= INTRO_DURATION || skipRequested) {
				onFinish();
				dispose();
				return;
			}

			update(t);
			render(now);
			requestAnimationFrame(animate);
		}

		const startTime = performance.now();

		function update(t) {
			const pr = Math.min(t / INTRO_DURATION, 1);

			// 0.0-0.5 neutron star appears
			const starApp = smoothstep(0, 0.5, t);
			core.scale.setScalar(0.15 + 0.85 * starApp);
			innerGlow.opacity = 0.3 * starApp;
			outerGlow.opacity = 0.08 * starApp;
			core.material.color.setHex(0xffffff);

			// 0.5-1.5 beams emerge, rotate, accelerate
			const beamEase = smoothstep(0.5, 1.5, t);
			beamA.opacity = beamEase;
			beamB.opacity = beamEase;
			const rotSpeed = 0.5 + 2.6 * beamEase;
			const rot = t * rotSpeed + beamEase * beamEase * 0.6;
			beamA.rotation.y = rot;
			beamA.rotation.z = rot * 0.25;
			beamB.rotation.y = -rot;
			beamB.rotation.z = -rot * 0.25;

			// magnetic rings appear + rotate
			rings.forEach((r, i) => {
				const re = smoothstep(0.5 + r.delay, 1.5, t);
				r.line.opacity = 0.22 * re;
				r.line.rotation.z = r.baseZ + t * r.speed;
				r.line.rotation.y = t * 0.15 * (i + 1);
			});

			// 1.5-2.2 luminosity builds, particles drift
			const build = smoothstep(1.5, 2.2, t);
			outerGlow.opacity = 0.08 * starApp + 0.45 * build;
			innerGlow.opacity = 0.3 * starApp + 0.25 * build;
			stars.material.opacity = build * 0.75;

			// slow particle drift before burst
			if (t < 2.2) {
				const drift = t * 0.012;
				particles.rotation.y = drift;
				particles.rotation.x = drift * 0.5;
			}

			// 2.2-2.6 cinematic burst
			if (t >= 2.2 && t < 2.6) {
				const b = (t - 2.2) / 0.4;
				const be = easeInOutCubic(b);
				shockwave.scale.setScalar(1 + be * 260);
				shockwave.opacity = 0.85 * (1 - be);
				// explode particles outward
				for (let i = 0; i < pCount; i++) {
					pPos[i * 3] += pDir[i * 3] * (0.12 + be * 1.6);
					pPos[i * 3 + 1] += pDir[i * 3 + 1] * (0.12 + be * 1.6);
					pPos[i * 3 + 2] += pDir[i * 3 + 2] * (0.12 + be * 1.6);
				}
				pGeo.attributes.position.needsUpdate = true;
				particles.opacity = 0.55 + 0.4 * Math.sin(b * Math.PI);
			}

			// 2.6-3.2 disperse into website background
			if (t >= 2.6) {
				const d = smoothstep(2.6, 3.2, t);
				particles.opacity = (1 - d) * 0.75;
				innerGlow.opacity = (0.3 * starApp + 0.25 * build) * (1 - d * 0.85);
				outerGlow.opacity = (0.08 * starApp + 0.45 * build) * (1 - d);
				shockwave.opacity = shockwave.opacity * (1 - d);
				beamA.opacity = beamEase * (1 - d);
				beamB.opacity = beamEase * (1 - d);
				rings.forEach((r) => {
					r.line.opacity = 0.22 * (1 - d);
				});
				stars.material.opacity = (1 - d) * 0.75;
			}

			camera.position.z = 14 - Math.sin(pr * Math.PI) * 0.5;
		}

		function render(now) {
			renderer.render(scene, camera);
		}

		requestAnimationFrame(animate);
	}
})();
