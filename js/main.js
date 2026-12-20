(() => {
	'use strict';

	const MOBILE_NAV_MAX = 820;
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
			document.body.classList.toggle('menu-open', open);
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

		window.addEventListener('resize', () => {
			if (open && window.innerWidth > MOBILE_NAV_MAX) setOpen(false);
		}, { passive: true });

		nav.addEventListener('focusout', (event) => {
			if (open && !nav.contains(event.relatedTarget)) setOpen(false);
		});
	}

	function initIsoHighlight() {
		const targets = Array.from(document.querySelectorAll('[id^="iso-"]'));
		if (!targets.length) return;

		function clear() {
			targets.forEach((target) => target.classList.remove('is-highlighted'));
		}

		function highlight(id) {
			const target = document.getElementById(id);
			if (!target || !target.id.startsWith('iso-')) return;
			clear();
			target.classList.add('is-highlighted');
		}

		function applyFromUrl() {
			const params = new URLSearchParams(window.location.search);
			const profile = params.get('iso');
			if (profile) {
				const candidate = 'iso-' + profile.replace(/[^a-z0-9-]/gi, '').toLowerCase();
				if (document.getElementById(candidate)) {
					highlight(candidate);
					return;
				}
			}
			if (window.location.hash.startsWith('#iso-')) {
				highlight(window.location.hash.slice(1));
			} else {
				clear();
			}
		}

		document.addEventListener('click', (event) => {
			const link = event.target.closest('a');
			if (!link) return;
			const href = link.getAttribute('href') || '';
			const hashIndex = href.indexOf('#iso-');
			if (hashIndex === -1) return;
			const id = href.slice(hashIndex + 1);
			if (!document.getElementById(id)) return;
			highlight(id);
			if (href.startsWith('#')) {
				try {
					window.history.replaceState(null, '', '#' + id);
				} catch (error) {
					/* ignore history errors */
				}
			}
		});

		window.addEventListener('hashchange', applyFromUrl);
		applyFromUrl();
	}

	function copyText(text) {
		if (navigator.clipboard && window.isSecureContext) {
			return navigator.clipboard.writeText(text);
		}
		return new Promise((resolve, reject) => {
			const area = document.createElement('textarea');
			area.value = text;
			area.setAttribute('readonly', '');
			area.style.position = 'fixed';
			area.style.opacity = '0';
			document.body.appendChild(area);
			area.select();
			try {
				if (document.execCommand('copy')) resolve();
				else reject(new Error('copy failed'));
			} catch (error) {
				reject(error);
			} finally {
				area.remove();
			}
		});
	}

	function initCopyButtons() {
		document.querySelectorAll('.copy-btn[data-copy]').forEach((button) => {
			button.addEventListener('click', () => {
				const value = button.getAttribute('data-copy') || '';
				if (!value) return;
				const original = button.textContent;
				copyText(value)
					.then(() => {
						button.textContent = 'Copied';
						button.classList.add('is-copied');
						window.setTimeout(() => {
							button.textContent = original;
							button.classList.remove('is-copied');
						}, 1600);
					})
					.catch(() => {
						button.textContent = 'Copy failed';
						window.setTimeout(() => { button.textContent = original; }, 1600);
					});
			});
		});
	}

	initNavigation();
	initIsoHighlight();
	initCopyButtons();
})();
