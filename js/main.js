// Silen Linux — site behavior
(() => {
	const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

	// --- Star field ---
	const starsEl = document.getElementById('stars');
	const starCount = window.innerWidth < 768 ? 90 : 150;

	for (let i = 0; i < starCount; i++) {
		const star = document.createElement('div');
		const x = Math.floor(Math.random() * 100);
		const y = Math.floor(Math.random() * 100);
		const size = Math.random() * 1.4 + 0.5;
		const opacity = Math.random() * 0.7 + 0.2;
		const delay = Math.random() * 6;
		const dur = Math.random() * 4 + 3;

		star.className = 'star';
		star.style.left = `${x}%`;
		star.style.top = `${y}%`;
		star.style.width = `${size}px`;
		star.style.height = `${size}px`;
		star.style.opacity = opacity;
		star.style.background = '#ffffff';
		star.style.borderRadius = '50%';
		star.style.position = 'absolute';
		star.style.zIndex = '0';
		star.style.boxShadow = `0 0 ${size * 6}px rgba(255,255,255,${opacity * 0.6})`;
		if (!REDUCED) {
			star.style.animation = `twinkle ${dur}s ease-in-out ${delay}s infinite`;
		}
		starsEl.appendChild(star);
	}

	const twinkleCSS = `
		@keyframes twinkle {
			0%, 100% { opacity: 0.25; transform: scale(1); }
			50% { opacity: 0.85; transform: scale(1.15); }
		}
	`;
	const style = document.createElement('style');
	style.textContent = twinkleCSS;
	document.head.appendChild(style);

	// --- Orbit lines (subtle motion behind pulsar) ---
	const orbitEl = document.getElementById('orbit-lines');
	for (let i = 0; i < 4; i++) {
		const line = document.createElement('div');
		const d = 120 + i * 80;
		const rot = (i * 45) % 360;
		line.style.position = 'absolute';
		line.style.inset = '50%';
		line.style.width = `${d}px`;
		line.style.height = `${d}px`;
		line.style.border = `1px solid rgba(92, 122, 153, 0.08)`;
		line.style.borderRadius = '50%';
		line.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
		line.style.zIndex = '1';
		line.style.pointerEvents = 'none';
		if (!REDUCED) {
			line.style.animation = `orbit ${12 + i * 4}s linear infinite`;
		}
		orbitEl.appendChild(line);
	}

	const orbitCSS = `
		@keyframes orbit {
			from { transform: translate(-50%, -50%) rotate(0deg); }
			to { transform: translate(-50%, -50%) rotate(360deg); }
		}
	`;
	const style2 = document.createElement('style');
	style2.textContent = orbitCSS;
	document.head.appendChild(style2);

	// --- Pulsar intro sequence ---
	const pulsar = document.getElementById('pulsar');
	const heroContent = document.getElementById('hero-content');
	const burst = document.getElementById('burst');
	const hero = document.getElementById('hero');

	let introDone = false;

	function startIntro() {
		if (introDone) return;
		introDone = true;

		if (REDUCED) {
			pulsar.classList.add('active');
			heroContent.classList.add('is-visible');
			return;
		}

		pulsar.classList.add('init');

		// frame: spin up + energy build
		requestAnimationFrame(() => {
			pulsar.classList.remove('init');
			pulsar.classList.add('active');
		});

		// controlled burst
		setTimeout(() => {
			pulsar.classList.add('burst');
		}, 2200);

		// hero content reveal after burst settles
		setTimeout(() => {
			pulsar.classList.add('fade');
			heroContent.classList.add('is-visible');
		}, 3600);
	}

	// Start on load, with a small paint delay so the first frame is clean
	requestAnimationFrame(() => {
		setTimeout(startIntro, 100);
	});

	// --- Scroll reveals ---
	const observer = new IntersectionObserver((entries) => {
		entries.forEach((entry) => {
			if (entry.isIntersecting) {
				entry.target.classList.add('is-visible');
				observer.unobserve(entry.target);
			}
		});
	}, { threshold: 0.12, rootMargin: '0px 0px -80px 0px' });

	document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));

	// --- Sticky nav tint on scroll ---
	const nav = document.getElementById('nav');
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

	// --- Mobile nav toggle ---
	const toggle = document.getElementById('nav-toggle');
	const links = document.getElementById('nav-links');
	let menuOpen = false;

	toggle.addEventListener('click', () => {
		menuOpen = !menuOpen;
		if (menuOpen) {
			links.style.display = 'flex';
			links.style.flexDirection = 'column';
			links.style.position = 'absolute';
			links.style.top = '64px';
			links.style.right = '20px';
			links.style.background = 'var(--surface)';
			links.style.border = '1px solid var(--line-dim)';
			links.style.borderRadius = '10px';
			links.style.padding = '16px';
			links.style.gap = '16px';
			links.style.width = '200px';
		} else {
			links.style.display = 'none';
		}
	});

	// Close menu on link click
	links.querySelectorAll('a').forEach((a) => {
		a.addEventListener('click', () => {
			menuOpen = false;
			links.style.display = 'none';
		});
	});

	// --- Parallax: subtle star drift on scroll ---
	window.addEventListener('scroll', () => {
		if (REDUCED) return;
		const y = window.scrollY;
		starsEl.style.transform = `translate3d(0, ${y * 0.12}px, 0)`;
	}, { passive: true });

	// Smooth scroll for anchor links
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
})();
