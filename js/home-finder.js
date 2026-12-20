(() => {
	'use strict';

	const input = document.getElementById('home-finder-input');
	const form = document.getElementById('home-finder-form');
	const list = document.getElementById('home-finder-list');
	const meta = document.getElementById('home-finder-meta');

	if (!input || !form || !list) return;

	let records = null;
	let loading = null;
	let timer = 0;

	function esc(html) {
		return String(html).replace(/[&<>"']/g, (c) => ({
			'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
		})[c]);
	}

	function defaultMeta() {
		if (!records) return 'Loading package index.';
		if (!records.length) return 'Package index is unavailable right now. Open the full package finder to retry.';
		return records.length + ' packages in main. Search by name, version, description or dependency.';
	}

	async function loadRecords() {
		if (records) return records;
		if (loading) return loading;
		loading = (async () => {
			const bundle = window.SILEN_PACKAGE_BUNDLE;
			if (bundle && bundle.branches && bundle.branches.main && bundle.branches.main.index) {
				const descMap = {};
				for (const row of (bundle.search_packages || [])) {
					if (row && row.branch === 'main' && row.name && row.description) {
						descMap[row.name] = row.description;
					}
				}
				records = (bundle.branches.main.index.packages || []).map((rec) => ({
					...rec,
					description: descMap[rec.name] || ''
				}));
				return records;
			}
			try {
				const [indexRes, descRes] = await Promise.all([
					fetch('packages/data/main/index.json'),
					fetch('packages/data/search/packages.json').catch(() => null)
				]);
				if (!indexRes.ok) throw new Error('index unavailable');
				const data = await indexRes.json();
				const descMap = {};
				if (descRes && descRes.ok) {
					try {
						const rows = await descRes.json();
						for (const row of rows) {
							if (row && row.branch === 'main' && row.name && row.description) {
								descMap[row.name] = row.description;
							}
						}
					} catch (error) {
						/* descriptions are optional */
					}
				}
				records = (data.packages || []).map((rec) => ({
					...rec,
					description: descMap[rec.name] || ''
				}));
			} catch (error) {
				records = [];
			}
			return records;
		})();
		return loading;
	}

	function renderResults(query) {
		if (!query) {
			list.innerHTML = '';
			if (meta) meta.textContent = defaultMeta();
			return;
		}
		if (!records) {
			if (meta) meta.textContent = loading ? 'Loading package index.' : defaultMeta();
			return;
		}
		if (!records.length) {
			list.innerHTML = '<li class="finder-empty">Package index is unavailable right now. Open the full package finder to retry.</li>';
			if (meta) meta.textContent = 'Package index is unavailable right now.';
			return;
		}

		const q = query.toLowerCase();
		const matches = records.filter((rec) => {
			const hay = (rec.name + ' ' + (rec.version || '') + ' ' + (rec.description || '') + ' ' + (rec.depends || []).join(' ')).toLowerCase();
			return hay.includes(q);
		});

		list.innerHTML = '';
		if (!matches.length) {
			const item = document.createElement('li');
			item.className = 'finder-empty';
			item.textContent = 'No packages match "' + query + '" in main.';
			list.appendChild(item);
			if (meta) meta.textContent = '0 packages match "' + query + '" in main.';
			return;
		}

		for (const rec of matches.slice(0, 6)) {
			const item = document.createElement('li');
			const link = document.createElement('a');
			link.className = 'finder-result';
			link.href = 'packages/index.html?name=' + encodeURIComponent(rec.name) + '&branch=main';
			const desc = rec.description || (rec.depends || []).join(', ') || 'No description';
			link.innerHTML = '<span><span class="finder-name">' + esc(rec.name) + '</span><span class="finder-desc">' + esc(desc) + '</span></span><span class="finder-ver">' + esc(rec.version + '-' + rec.release) + '</span>';
			item.appendChild(link);
			list.appendChild(item);
		}
		if (meta) {
			const shown = matches.length > 6 ? ' Showing first 6.' : '';
			meta.textContent = matches.length + ' package' + (matches.length === 1 ? '' : 's') + ' match "' + query + '" in main.' + shown;
		}
	}

	async function update() {
		const query = input.value.trim();
		if (!query) {
			renderResults('');
			return;
		}
		await loadRecords();
		if (records === null) return;
		renderResults(query);
	}

	input.addEventListener('input', () => {
		window.clearTimeout(timer);
		timer = window.setTimeout(update, 60);
	});

	input.addEventListener('focus', () => {
		loadRecords();
	});

	form.addEventListener('submit', (event) => {
		event.preventDefault();
		const query = input.value.trim();
		window.location.href = 'packages/index.html' + (query ? '?q=' + encodeURIComponent(query) : '');
	});

	document.querySelectorAll('[data-home-query]').forEach((button) => {
		button.addEventListener('click', () => {
			input.value = button.getAttribute('data-home-query') || '';
			input.focus();
			update();
		});
	});

	if (meta) meta.textContent = defaultMeta();
	loadRecords().then(() => {
		if (!input.value.trim()) renderResults('');
	});
})();
