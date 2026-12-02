(() => {
	const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const params = new URLSearchParams(window.location.search);
	const FORCE_INTRO = params.get('intro') === 'force';
	const DISABLE_INTRO = params.get('intro') === 'off';
	const FREEZE_PARAM = parseFloat(params.get('intro-freeze'));
	const FREEZE_TIME = Number.isFinite(FREEZE_PARAM) ? Math.max(0, FREEZE_PARAM) : null;
	const INTRO_FLAG = 'silen_intro_seen';

	// --- Elements ---
	const introEl = document.getElementById('intro');
	const introCanvas = document.getElementById('intro-canvas');
	const introSkip = document.getElementById('intro-skip');
	const nav = document.getElementById('nav');
	const navLinks = document.getElementById('nav-links');
	const navToggle = document.getElementById('nav-toggle');
	const heroContent = document.getElementById('hero-content');
	const body = document.body;

	// --- Navigation ---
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
		window.addEventListener(
			'scroll',
			() => {
				if (!ticking) {
					window.requestAnimationFrame(updateNav);
					ticking = true;
				}
			},
			{ passive: true }
		);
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
				el.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });
			}
		});
	});

	// --- Scroll reveals ---
	let revealsInitialized = false;
	function initReveals() {
		if (revealsInitialized) return;
		revealsInitialized = true;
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

	// --- Intro orchestration ---
	function supportsWebGL() {
		try {
			const canvas = document.createElement('canvas');
			return !!(canvas.getContext('webgl2') || canvas.getContext('webgl'));
		} catch (error) {
			return false;
		}
	}

	function introSeen() {
		try {
			return sessionStorage.getItem(INTRO_FLAG) === '1';
		} catch (error) {
			return false;
		}
	}

	function markIntroSeen() {
		try {
			sessionStorage.setItem(INTRO_FLAG, '1');
		} catch (error) {
			/* storage can be unavailable in private modes */
		}
	}

	function hideIntroOverlay() {
		if (!introEl) return;
		introEl.classList.add('intro--finished');
		introEl.setAttribute('aria-hidden', 'true');
		window.setTimeout(() => {
			introEl.style.display = 'none';
		}, 60);
	}

	function revealSite(immediate) {
		body.classList.add('intro-reveal');
		body.classList.remove('intro-pending');
		if (heroContent) heroContent.classList.add('is-visible');
		if (introEl) introEl.classList.add(immediate ? 'intro--skip' : 'intro--releasing');
		initReveals();
		activateHeroPulsar();
	}

	function activateHeroPulsar() {
		const pulsar = document.getElementById('pulsar');
		if (pulsar && !pulsar.classList.contains('active')) {
			pulsar.classList.add('active');
		}
	}

	function finishIntro(controller, immediate) {
		if (!introEl) return;
		markIntroSeen();
		body.style.overflow = '';
		if (controller) controller.dispose();
		if (immediate) {
			introEl.classList.add('intro--skip');
			window.setTimeout(() => hideIntroOverlay(), 260);
		} else {
			hideIntroOverlay();
		}
		if (heroContent) heroContent.classList.add('is-visible');
	}

	const introAllowed =
		!!introEl &&
		!!introCanvas &&
		!REDUCED &&
		!DISABLE_INTRO &&
		!introSeen() &&
		supportsWebGL();

	if (FREEZE_TIME !== null && introEl && introCanvas && supportsWebGL() && !REDUCED) {
		body.classList.add('intro-pending');
		body.style.overflow = 'hidden';
		import('./intro.js')
			.then(({ playPulsarIntro }) => {
				playPulsarIntro(introCanvas, { freezeTime: FREEZE_TIME });
			})
			.catch(() => {
				revealSite(true);
				finishIntro(null, true);
			});
		return;
	}

	if (!introAllowed) {
		if (introEl) {
			introEl.style.display = 'none';
		}
		if (heroContent) heroContent.classList.add('is-visible');
		initReveals();
		activateHeroPulsar();
		return;
	}

	body.classList.add('intro-pending');
	body.style.overflow = 'hidden';

	let controller = null;
	let settled = false;
	let skipped = false;
	let safetyTimer = 0;
	let keyHandler = null;

	function settle(immediate) {
		if (settled) return;
		settled = true;
		if (safetyTimer) window.clearTimeout(safetyTimer);
		if (keyHandler) window.removeEventListener('keydown', keyHandler);
		finishIntro(controller, immediate);
		controller = null;
	}

	function requestSkip() {
		if (settled) return;
		skipped = true;
		if (controller) {
			controller.skip();
		} else {
			revealSite(true);
			settle(true);
		}
	}

	if (introSkip) {
		introSkip.hidden = false;
		introSkip.addEventListener('click', requestSkip);
	}

	keyHandler = (event) => {
		if (event.key === 'Escape') requestSkip();
	};
	window.addEventListener('keydown', keyHandler);

	safetyTimer = window.setTimeout(() => {
		if (!settled) {
			revealSite(true);
			settle(true);
		}
	}, 9000);

	import('./intro.js')
		.then(({ playPulsarIntro }) => {
			if (settled) return;
			controller = playPulsarIntro(introCanvas, {
				onTransition() {
					revealSite(skipped);
				},
				onComplete() {
					settle(false);
				},
				onContextLost() {
					revealSite(true);
					settle(true);
				},
			});
		})
		.catch(() => {
			revealSite(true);
			settle(true);
		});
})();
