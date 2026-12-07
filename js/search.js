(() => {
	'use strict';

	const input = document.getElementById('search-input');
	const clearBtn = document.getElementById('search-clear');
	const meta = document.getElementById('search-meta');
	const form = document.getElementById('search-form');
	const engineInputs = Array.from(document.querySelectorAll('input[name="engine"]'));

	if (!input || !form) return;

	const ENGINES = {
		duckduckgo: {
			name: 'DuckDuckGo',
			action: 'https://duckduckgo.com/',
			param: 'q',
			home: 'https://duckduckgo.com/'
		},
		google: {
			name: 'Google',
			action: 'https://www.google.com/search',
			param: 'q',
			home: 'https://www.google.com/'
		},
		brave: {
			name: 'Brave Search',
			action: 'https://search.brave.com/search',
			param: 'q',
			home: 'https://search.brave.com/'
		}
	};

	function selectedEngine() {
		const checked = engineInputs.find((item) => item.checked);
		return (checked && ENGINES[checked.value]) ? checked.value : 'duckduckgo';
	}

	function updateEngine() {
		const key = selectedEngine();
		const engine = ENGINES[key];
		form.action = engine.action;
		input.name = engine.param;
		if (meta) meta.textContent = 'Search with ' + engine.name + ', or enter a URL to go directly.';
		try {
			window.localStorage.setItem('silen_search_engine', key);
		} catch (error) {
			/* storage can be unavailable */
		}
	}

	function readQuery() {
		try {
			return new URLSearchParams(window.location.search).get('q') || '';
		} catch (error) {
			return '';
		}
	}

	function syncClear() {
		if (clearBtn) clearBtn.hidden = input.value.length === 0;
	}

	function looksLikeUrl(value) {
		const v = value.trim();
		if (!v || /\s/.test(v)) return false;
		if (/^https?:\/\//i.test(v)) return true;
		if (/^localhost(:\d+)?(\/.*)?$/i.test(v)) return true;
		if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(v)) return true;
		if (/^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(:\d+)?(\/[^\s]*)?$/i.test(v)) return true;
		return false;
	}

	function toUrl(value) {
		const v = value.trim();
		if (/^https?:\/\//i.test(v)) return v;
		return 'https://' + v;
	}

	function navigate(query) {
		const q = String(query || '').trim();
		if (!q) return false;
		if (looksLikeUrl(q)) {
			window.location.href = toUrl(q);
			return true;
		}
		const engine = ENGINES[selectedEngine()];
		const url = new URL(engine.action);
		url.searchParams.set(engine.param, q);
		window.location.href = url.toString();
		return true;
	}

	const saved = (() => {
		try {
			return window.localStorage.getItem('silen_search_engine');
		} catch (error) {
			return null;
		}
	})();

	if (saved && ENGINES[saved]) {
		const match = engineInputs.find((item) => item.value === saved);
		if (match) match.checked = true;
	}

	engineInputs.forEach((item) => {
		item.addEventListener('change', updateEngine);
	});

	input.addEventListener('input', syncClear);

	if (clearBtn) {
		clearBtn.addEventListener('click', () => {
			input.value = '';
			syncClear();
			input.focus();
		});
	}

	form.addEventListener('submit', (event) => {
		event.preventDefault();
		const query = input.value.trim();
		if (!query) {
			input.focus();
			return;
		}
		input.value = query;
		navigate(query);
	});

	const initial = readQuery();
	if (initial) {
		input.value = initial;
		updateEngine();
		syncClear();
		navigate(initial);
		return;
	}

	updateEngine();
	syncClear();
})();
