(() => {
	'use strict';

const root = document.documentElement;
const body = document.body;
const REDUCED = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;
const MOBILE_NAV_MAX = 860;

const nav = document.getElementById('nav');
const navToggle = document.getElementById('nav-toggle');
const navLinks = document.getElementById('nav-links');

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

	function initScrollReveal() {
		const items = document.querySelectorAll('.reveal');
		if (!items.length) return;

		if (REDUCED || !('IntersectionObserver' in window)) {
			items.forEach((el) => el.classList.add('revealed'));
			return;
		}

		const observer = new IntersectionObserver(
			(entries) => {
				entries.forEach((entry) => {
					if (entry.isIntersecting) {
						entry.target.classList.add('revealed');
						observer.unobserve(entry.target);
					}
				});
			},
			{ threshold: 0.12, rootMargin: '0px 0px -80px 0px' }
		);

		items.forEach((el) => observer.observe(el));
	}

	initScrollReveal();
	initNavigation();
	initScrollSpy();
	initAnchorScrolling();
})();
