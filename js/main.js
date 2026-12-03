(() => {
	'use strict';

	const root = document.documentElement;
	const body = document.body;
	const REDUCED = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;
	const INTRO_KEY = 'silen_intro_seen';
	const INTRO_REVEAL_MS = 1450;
	const INTRO_FINISH_MS = 1900;
	const MOBILE_NAV_MAX = 860;

	const intro = document.getElementById('intro');
	const nav = document.getElementById('nav');
	const navToggle = document.getElementById('nav-toggle');
	const navLinks = document.getElementById('nav-links');

	function markIntroSeen() {
		try {
			window.sessionStorage.setItem(INTRO_KEY, '1');
		} catch (error) {
			/* storage can be unavailable in private modes */
		}
	}

	function initIntro() {
		if (!intro) return;

		if (root.classList.contains('intro-skip')) {
			intro.style.display = 'none';
			markIntroSeen();
			return;
		}

		let finished = false;
		let revealTimer = 0;
		let finishTimer = 0;

		function reveal() {
			if (finished) return;
			intro.classList.add('intro--releasing');
			body.classList.remove('intro-playing');
		}

		function finish() {
			if (finished) return;
			finished = true;
			window.clearTimeout(revealTimer);
			window.clearTimeout(finishTimer);
			window.removeEventListener('keydown', onKey);
			intro.removeEventListener('click', onSkip);
			intro.removeEventListener('animationend', onAnimationEnd);
			intro.classList.add('intro--finished');
			intro.setAttribute('aria-hidden', 'true');
			body.classList.remove('intro-playing');
			markIntroSeen();
		}

		function skip() {
			if (finished) return;
			reveal();
			window.clearTimeout(revealTimer);
			window.clearTimeout(finishTimer);
			markIntroSeen();
			finishTimer = window.setTimeout(finish, 380);
		}

		function onSkip() {
			skip();
		}

		function onKey(event) {
			if (event.key === 'Escape') skip();
		}

		function onAnimationEnd(event) {
			if (event.animationName === 'intro-dismiss') finish();
		}

		body.classList.add('intro-playing');
		intro.addEventListener('click', onSkip);
		intro.addEventListener('animationend', onAnimationEnd);
		window.addEventListener('keydown', onKey);
		revealTimer = window.setTimeout(reveal, INTRO_REVEAL_MS);
		finishTimer = window.setTimeout(finish, INTRO_FINISH_MS);
	}

	function initNavigation() {
		if (!navToggle || !navLinks) return;

		let open = false;

		function setOpen(next, returnFocus) {
			open = next;
			navToggle.setAttribute('aria-expanded', String(open));
			navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
			navLinks.classList.toggle('is-open', open);
			body.classList.toggle('menu-open', open);
			if (!open && returnFocus) navToggle.focus();
		}

		navToggle.addEventListener('click', () => setOpen(!open));

		navLinks.addEventListener('click', (event) => {
			if (event.target.closest('a')) setOpen(false);
		});

		document.addEventListener('click', (event) => {
			if (open && nav && !nav.contains(event.target)) setOpen(false);
		});

		document.addEventListener('keydown', (event) => {
			if (event.key === 'Escape' && open) setOpen(false, true);
		});

		window.addEventListener(
			'resize',
			() => {
				if (open && window.innerWidth > MOBILE_NAV_MAX) setOpen(false);
			},
			{ passive: true }
		);

		nav.addEventListener('focusout', (event) => {
			if (open && !nav.contains(event.relatedTarget)) setOpen(false);
		});
	}

	function initScrollSpy() {
		if (!navLinks) return;

		const entries = Array.from(navLinks.querySelectorAll('a[href^="#"]'))
			.map((link) => {
				const id = link.getAttribute('href').slice(1);
				const section = document.getElementById(id);
				return section ? { link, section } : null;
			})
			.filter(Boolean);

		if (!entries.length) return;

		let activeId = '';
		let ticking = false;

		function update() {
			ticking = false;
			const offset = (nav ? nav.offsetHeight : 0) + 32;
			let current = '';

			for (const entry of entries) {
				if (entry.section.getBoundingClientRect().top <= offset) {
					current = entry.section.id;
				}
			}

			if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
				current = entries[entries.length - 1].section.id;
			}

			if (current === activeId) return;
			activeId = current;

			for (const entry of entries) {
				const isActive = entry.section.id === current;
				entry.link.classList.toggle('is-active', isActive);
				if (isActive) {
					entry.link.setAttribute('aria-current', 'location');
				} else {
					entry.link.removeAttribute('aria-current');
				}
			}
		}

		function requestUpdate() {
			if (ticking) return;
			ticking = true;
			window.requestAnimationFrame(update);
		}

		window.addEventListener('scroll', requestUpdate, { passive: true });
		window.addEventListener('resize', requestUpdate, { passive: true });
		window.addEventListener('load', requestUpdate);

		if ('ResizeObserver' in window) {
			new ResizeObserver(requestUpdate).observe(document.body);
		}

		update();
	}

	function initAnchorScrolling() {
		document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
			anchor.addEventListener('click', (event) => {
				const href = anchor.getAttribute('href');
				if (!href || href === '#') return;

				const target = document.getElementById(href.slice(1));
				if (!target) return;

				event.preventDefault();
				target.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' });

				if (!target.hasAttribute('tabindex')) {
					target.setAttribute('tabindex', '-1');
					target.addEventListener(
						'blur',
						() => {
							target.removeAttribute('tabindex');
						},
						{ once: true }
					);
				}
				target.focus({ preventScroll: true });
			});
		});
	}

	initIntro();
	initNavigation();
	initScrollSpy();
	initAnchorScrolling();
})();
