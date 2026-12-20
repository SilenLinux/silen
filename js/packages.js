(() => {
	'use strict';

	const BASE = 'data';
	const PAGE_SIZE = 50;

	const state = {
		branch: 'main',
		query: '',
		sort: 'name',
		dir: 'asc',
		page: 1,
		records: [],
		filtered: [],
		details: {},
		error: ''
	};

	const els = {};
	function id(n) { return document.getElementById(n); }
	function initEls() {
		els.branch = id('pkg-branch');
		els.search = id('pkg-search');
		els.clear = id('pkg-clear');
		els.meta = id('pkg-meta');
		els.count = id('pkg-count');
		els.synced = id('pkg-synced');
		els.status = id('pkg-status');
		els.list = id('pkg-list');
		els.empty = id('pkg-empty');
		els.pagination = id('pkg-pagination');
		els.sort = id('pkg-sort');
		els.detailSection = id('pkg-detail-section');
		els.detailInner = id('pkg-detail-inner');
		els.detailLoading = id('pkg-detail-loading');
		els.detailContent = id('pkg-detail-content');
		els.detailError = id('pkg-detail-error');
		els.back = id('pkg-back');
		els.fileSearch = id('pkg-file-search');
		els.fileMeta = id('pkg-file-meta');
		els.fileList = id('pkg-file-list');
		els.fileEmpty = id('pkg-file-empty');
		els.fileSection = id('pkg-file-section');
		els.browseSection = id('pkg-browse-section');
	}

	function esc(html) {
		return String(html).replace(/[&<>"']/g, (c) => ({
			'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
		})[c]);
	}

	function readURL() {
		const params = new URLSearchParams(window.location.search);
		const name = params.get('name');
		const branch = params.get('branch');
		const query = params.get('q');
		if (branch && ['main', 'testing', 'experimental'].includes(branch)) {
			state.branch = branch;
			if (els.branch) els.branch.value = branch;
		}
		if (query && els.search) {
			state.query = query;
			els.search.value = query;
			if (els.clear) els.clear.hidden = false;
		}
		return name;
	}

	function syncMeta(sync) {
		if (!sync || !sync.branches) return;
		const b = sync.branches[state.branch];
		if (els.count) els.count.textContent = b && b.count != null ? b.count : (state.records.length || 0);
		if (els.synced && sync.last_sync) {
			const date = new Date(sync.last_sync);
			els.synced.textContent = 'Index synced ' + (Number.isNaN(date.getTime()) ? sync.last_sync : date.toUTCString());
		}
	}

	let descriptions = null;
	async function loadDescriptions() {
		if (descriptions) return descriptions;
		try {
			const res = await fetch(`${BASE}/search/packages.json`);
			if (!res.ok) throw new Error('search index unavailable');
			const rows = await res.json();
			const map = {};
			for (const row of rows) {
				if (row && row.name && row.description) map[row.branch + ':' + row.name] = row.description;
			}
			descriptions = map;
		} catch (error) {
			descriptions = {};
		}
		return descriptions;
	}

	async function loadBranch() {
		if (els.status) { els.status.textContent = 'Loading...'; els.status.className = 'packages-status'; }
		state.error = '';
		let sync = null;
		try {
			const syncRes = await fetch(`${BASE}/sync.json`);
			if (syncRes.ok) sync = await syncRes.json();
			const branchInfo = sync && sync.branches ? sync.branches[state.branch] : null;
			if (branchInfo && branchInfo.available === false) {
				throw new Error(branchInfo.error || 'branch unavailable');
			}
			const [idxRes, descMap] = await Promise.all([
				fetch(`${BASE}/${state.branch}/index.json`),
				loadDescriptions()
			]);
			if (!idxRes.ok) {
				throw new Error('index unavailable');
			}
			const index = await idxRes.json();
			state.records = (index.packages || []).map((rec) => ({
				...rec,
				description: (descMap && descMap[state.branch + ':' + rec.name]) || rec.description || ''
			}));
		} catch (error) {
			state.records = [];
			state.error = error && error.message ? error.message : 'Unable to load package index.';
			if (els.status) {
				const unavailable = sync && sync.branches && sync.branches[state.branch] && !sync.branches[state.branch].available;
				els.status.textContent = unavailable
					? 'Branch unavailable: ' + state.error
					: 'Unable to load package index.';
				els.status.className = 'packages-status error';
				if (sync) syncMeta(sync);
			}
			render();
			return;
		}
		state.page = 1;
		syncMeta(sync);
		if (els.status) { els.status.textContent = ''; els.status.className = 'packages-status'; }
		render();
	}

	function matchQuery(rec) {
		const q = state.query;
		if (!q) return true;
		const hay = (rec.name + ' ' + (rec.version || '') + ' ' + (rec.description || '') + ' ' + (rec.depends || []).join(' ')).toLowerCase();
		const ql = q.toLowerCase();
		return hay.includes(ql);
	}

	function sortRecords(list) {
		return [...list].sort((a, b) => {
			let av = state.sort === 'name' ? a.name : (a.version || '');
			let bv = state.sort === 'name' ? b.name : (b.version || '');
			if (av < bv) return state.dir === 'asc' ? -1 : 1;
			if (av > bv) return state.dir === 'asc' ? 1 : -1;
			return 0;
		});
	}

	function render() {
		if (state.error) {
			if (els.list) els.list.innerHTML = '';
			if (els.empty) els.empty.hidden = true;
			if (els.pagination) els.pagination.hidden = true;
			if (els.count) els.count.textContent = '0';
			updateSortButtons();
			return;
		}

		const filtered = state.records.filter(matchQuery);
		state.filtered = filtered;
		const sorted = sortRecords(filtered);

		const total = filtered.length;
		const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
		if (state.page > pages) state.page = pages;
		const start = (state.page - 1) * PAGE_SIZE;
		const page = sorted.slice(start, start + PAGE_SIZE);

		if (els.count) els.count.textContent = total;

		if (els.list) {
			els.list.innerHTML = '';
			if (page.length === 0) {
				if (els.empty) els.empty.hidden = false;
				if (els.pagination) els.pagination.hidden = true;
			} else {
				if (els.empty) els.empty.hidden = true;
				if (els.pagination) els.pagination.hidden = false;
				for (const rec of page) {
					const row = document.createElement('a');
					row.className = 'packages-row';
					row.href = `?name=${encodeURIComponent(rec.name)}&branch=${state.branch}`;
					row.setAttribute('role', 'option');
					row.setAttribute('aria-label', rec.name + ' ' + rec.version + '-' + rec.release);
					row.innerHTML = `
						<div class="packages-name">${esc(rec.name)}</div>
						<div class="packages-version">${esc(rec.version)}-${esc(rec.release)}</div>
						<div class="packages-desc">${esc(rec.description || '')}</div>
						<div class="packages-arch">${esc(rec.arch)}</div>
						<div class="packages-branch">${esc(state.branch)}</div>
					`;
					els.list.appendChild(row);
				}
				renderPagination(total, pages);
			}
		}

		updateSortButtons();
	}

	function renderPagination(total, pages) {
		if (!els.pagination) return;
		els.pagination.innerHTML = '';
		const show = (p, label) => {
			const a = document.createElement('a');
			a.href = '#';
			a.textContent = label;
			a.className = p === state.page ? 'packages-page-current' : '';
			if (p === state.page) a.setAttribute('aria-current', 'page');
			a.addEventListener('click', (e) => {
				e.preventDefault();
				if (p !== state.page) { state.page = p; render(); }
			});
			els.pagination.appendChild(a);
		};
		show(1, 'First');
		const lo = Math.max(1, state.page - 2), hi = Math.min(pages, state.page + 2);
		if (lo > 1) {
			const d = document.createElement('span');
			d.textContent = '...';
			d.className = 'packages-ellipsis';
			els.pagination.appendChild(d);
		}
		for (let p = lo; p <= hi; p++) show(p, String(p));
		if (hi < pages) {
			const d = document.createElement('span');
			d.textContent = '...';
			d.className = 'packages-ellipsis';
			els.pagination.appendChild(d);
		}
		show(pages, 'Last');
	}

	function updateSortButtons() {
		if (!els.sort) return;
		for (const btn of els.sort.querySelectorAll('.packages-sort-btn')) {
			const active = btn.dataset.sort === state.sort && btn.dataset.dir === state.dir;
			btn.classList.toggle('is-active', active);
			btn.setAttribute('aria-pressed', String(active));
			const arrow = btn.querySelector('.packages-sort-arrow');
			if (arrow) arrow.textContent = active ? (state.dir === 'asc' ? '▼' : '▶') : '▶';
		}
	}

	function setDetailMode(open) {
		document.body.classList.toggle('pkg-detail-open', open);
		if (els.browseSection) els.browseSection.hidden = open;
		if (els.fileSection) els.fileSection.hidden = open;
	}

	async function loadDetail(name) {
		if (!els.detailContent) return;
		setDetailMode(true);
		els.detailSection.hidden = false;
		els.detailInner.hidden = false;
		els.detailContent.hidden = true;
		els.detailError.hidden = true;
		els.detailLoading.hidden = false;
		window.scrollTo({ top: 0, behavior: 'smooth' });

		try {
			const res = await fetch(`${BASE}/${state.branch}/${encodeURIComponent(name)}.json`);
			if (!res.ok) throw new Error('package not found');
			const d = await res.json();
			state.details[name] = d;
			renderDetail(d);
			const params = new URLSearchParams(window.location.search);
			params.set('name', d.name || name);
			params.set('branch', state.branch);
			params.delete('q');
			window.history.replaceState(null, '', '?' + params.toString());
		} catch (error) {
			els.detailLoading.hidden = true;
			els.detailError.hidden = false;
			els.detailError.textContent = 'Unable to load package details.';
		}
	}

	function formatSize(bytes) {
		if (bytes == null || bytes <= 0) return 'Not available';
		const units = ['B', 'kB', 'MB', 'GB'];
		let i = 0, v = bytes;
		while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
		return v.toFixed(i === 0 ? 0 : 1) + ' ' + units[i];
	}

	function depLink(text) {
		return `<a class="packages-dep-link" href="?name=${esc(text)}&branch=${esc(state.branch)}">${esc(text)}</a>`;
	}

	function copyCommand(text, button) {
		const done = (label, ok) => {
			button.textContent = label;
			button.classList.add(ok ? 'copied' : 'error');
			window.setTimeout(() => {
				button.textContent = 'Copy';
				button.classList.remove('copied', 'error');
			}, 1600);
		};
		const fallback = () => {
			const area = document.createElement('textarea');
			area.value = text;
			area.setAttribute('readonly', '');
			area.style.position = 'fixed';
			area.style.opacity = '0';
			document.body.appendChild(area);
			area.select();
			let ok = false;
			try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
			area.remove();
			done(ok ? 'Copied' : 'Copy failed', ok);
		};
		if (navigator.clipboard && window.isSecureContext) {
			navigator.clipboard.writeText(text).then(() => done('Copied', true)).catch(fallback);
		} else {
			fallback();
		}
	}

	function renderDetail(d) {
		if (!els.detailContent) return;
		els.detailLoading.hidden = true;
		els.detailContent.hidden = false;

		const depends = (d.depends || []).map(depLink).join(', ') || 'None';
		const buildDepends = (d.build_depends || []).map(depLink).join(', ') || 'None';
		const reverse = (d.reverse_depends || []).map(depLink).join(', ') || 'None';

		let html = `
			<div class="packages-detail-head">
				<p class="eyebrow">Package detail / ${esc(d.branch || state.branch)}</p>
				<h2 class="packages-detail-title">${esc(d.name)}</h2>
				<p class="packages-detail-sub">${esc(d.version)}-${esc(d.release)} &middot; ${esc(d.arch)} &middot; ${esc(d.branch || state.branch)}</p>
				${d.description ? `<p class="packages-detail-desc">${esc(d.description)}</p>` : ''}
				<div class="packages-detail-meta">
					<span>${esc(d.arch)}</span>
					<span>${esc(d.branch || state.branch)}</span>
					${d.license ? `<span>${esc(d.license)}</span>` : ''}
					${d.download_size ? `<span>Download ${formatSize(d.download_size)}</span>` : ''}
					${d.installed_size ? `<span>Installed ${formatSize(d.installed_size)}</span>` : ''}
					${d.file_count ? `<span>${esc(d.file_count)} files</span>` : ''}
				</div>
			</div>

			<div class="packages-detail-grid">
				<div class="packages-detail-column">
					<div class="packages-detail-spec">
						<h3>Dependencies</h3>
						<p>${depends}</p>
						<h3>Build dependencies</h3>
						<p>${buildDepends}</p>
						<h3>Required by</h3>
						<p>${reverse}</p>
					</div>
				</div>
				<div class="packages-detail-column">
					<dl class="spec-table packages-detail-facts">
						${d.license ? `<div class="spec-table__row"><dt>License</dt><dd>${esc(d.license)}</dd></div>` : ''}
						${d.upstream_url ? `<div class="spec-table__row"><dt>Upstream</dt><dd><a href="${esc(d.upstream_url)}" target="_blank" rel="noopener">${esc(d.upstream_url)}</a></dd></div>` : ''}
						${d.recipe_url ? `<div class="spec-table__row"><dt>Recipe</dt><dd><a href="${esc(d.recipe_url)}" target="_blank" rel="noopener">SPKBUILD on GitHub</a></dd></div>` : ''}
						${d.url ? `<div class="spec-table__row"><dt>Archive</dt><dd><a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.filename)}</a></dd></div>` : ''}
						${d.sha256 ? `<div class="spec-table__row"><dt>SHA-256</dt><dd><code>${esc(d.sha256)}</code></dd></div>` : ''}
					</dl>
					<div class="packages-install">
						<p class="packages-detail-spec"><strong>Install on Silen</strong></p>
						<div class="packages-cmd">
							<code>sudo spk get ${esc(d.name)}</code>
							<button class="packages-copy" id="pkg-copy" type="button" aria-label="Copy install command">Copy</button>
						</div>
					</div>
				</div>
			</div>
		`;

		els.detailContent.innerHTML = html;

		const copyBtn = id('pkg-copy');
		if (copyBtn) {
			copyBtn.addEventListener('click', () => copyCommand(`sudo spk get ${d.name}`, copyBtn));
		}

		els.detailContent.querySelectorAll('.packages-dep-link').forEach((a) => {
			a.addEventListener('click', (e) => {
				e.preventDefault();
				const name = a.textContent.trim();
				loadDetail(name);
			});
		});
	}

	function showDetail() {
		setDetailMode(false);
		if (els.detailSection) els.detailSection.hidden = true;
	}

	function initListEvents() {
		if (els.branch) {
			els.branch.addEventListener('change', () => {
				state.branch = els.branch.value;
				state.page = 1;
				state.records = [];
				if (els.status) { els.status.textContent = ''; els.status.className = 'packages-status'; }
				const params = new URLSearchParams(window.location.search);
				params.set('branch', state.branch);
				params.delete('name');
				params.delete('q');
				window.history.replaceState(null, '', '?' + params.toString());
				loadBranch();
			});
		}
		if (els.search) {
			els.search.addEventListener('input', () => {
				state.query = els.search.value.trim();
				if (els.clear) els.clear.hidden = state.query.length === 0;
				state.page = 1;
				const params = new URLSearchParams(window.location.search);
				if (state.query) params.set('q', state.query);
				else params.delete('q');
				params.delete('name');
				window.history.replaceState(null, '', params.toString() ? '?' + params.toString() : window.location.pathname);
				if (!state.records.length && !state.error) return;
				render();
			});
		}
		if (els.clear) {
			els.clear.addEventListener('click', () => {
				els.search.value = '';
				state.query = '';
				els.clear.hidden = true;
				state.page = 1;
				const params = new URLSearchParams(window.location.search);
				params.delete('q');
				params.delete('name');
				window.history.replaceState(null, '', params.toString() ? '?' + params.toString() : window.location.pathname);
				render();
				els.search.focus();
			});
		}
		if (els.sort) {
			els.sort.addEventListener('click', (e) => {
				const btn = e.target.closest('.packages-sort-btn');
				if (!btn) return;
				const s = btn.dataset.sort;
				if (s === state.sort) state.dir = state.dir === 'asc' ? 'desc' : 'asc';
				else { state.sort = s; state.dir = 'asc'; }
				state.page = 1;
				render();
			});
		}
		if (els.back) {
			els.back.addEventListener('click', () => {
				showDetail();
				const params = new URLSearchParams(window.location.search);
				params.delete('name');
				window.history.replaceState(null, '', params.toString() ? '?' + params.toString() : window.location.pathname);
				if (!state.records.length && !state.error) loadBranch();
			});
		}
	}

	// File search (lazy-loaded)
	let fileIndexLoaded = false;
	let fileIndex = null;
	async function loadFileIndex() {
		if (fileIndexLoaded) return fileIndex;
		fileIndexLoaded = true;
		try {
			const res = await fetch(`${BASE}/search/files.json`);
			if (!res.ok) throw new Error('file index unavailable');
			fileIndex = await res.json();
		} catch (error) {
			fileIndex = {};
		}
		return fileIndex;
	}

	function initFileSearch() {
		if (!els.fileSearch) return;
		let timer = 0;
		els.fileSearch.addEventListener('input', () => {
			window.clearTimeout(timer);
			timer = window.setTimeout(() => runFileSearch(), 150);
		});
	}

	async function runFileSearch() {
		const q = els.fileSearch.value.trim().toLowerCase();
		if (!q) {
			if (els.fileList) { els.fileList.innerHTML = ''; els.fileList.hidden = true; }
			if (els.fileEmpty) els.fileEmpty.hidden = true;
			if (els.fileMeta) els.fileMeta.textContent = '';
			return;
		}
		const index = await loadFileIndex();
		const hasIndex = index && Object.keys(index).length > 0;
		const matches = [];
		if (hasIndex) {
			for (const [path, pkgs] of Object.entries(index)) {
				if (path.toLowerCase().includes(q)) {
					for (const pkg of pkgs) {
						matches.push({ path, pkg });
					}
				}
			}
		}
		matches.sort((a, b) => a.path.localeCompare(b.path) || a.pkg.localeCompare(b.pkg));
		if (els.fileMeta) {
			els.fileMeta.textContent = hasIndex
				? matches.length + ' match' + (matches.length === 1 ? '' : 'es')
				: 'Published file index is empty';
		}
		if (els.fileList) {
			els.fileList.innerHTML = '';
			els.fileList.hidden = !hasIndex || matches.length === 0;
			for (const m of matches.slice(0, 200)) {
				const [branch, name] = m.pkg.split(':');
				const row = document.createElement('a');
				row.className = 'packages-file-match';
				row.href = `?name=${encodeURIComponent(name)}&branch=${encodeURIComponent(branch)}`;
				row.innerHTML = `
					<div class="packages-file-path">${esc(m.path)}</div>
					<div class="packages-file-pkg">${esc(name)}</div>
					<div class="packages-file-branch">${esc(branch)}</div>
				`;
				row.addEventListener('click', (e) => {
					e.preventDefault();
					state.branch = branch;
					if (els.branch) els.branch.value = branch;
					loadDetail(name);
				});
				els.fileList.appendChild(row);
			}
		}
		if (els.fileEmpty) {
			els.fileEmpty.hidden = hasIndex && matches.length > 0;
			if (!hasIndex) {
				els.fileEmpty.innerHTML = '<p>No published file index is available yet.</p><p class="packages-empty-note">Package names, versions, descriptions and dependencies are searchable above. File manifests are added when the signed repository sync publishes them.</p>';
			}
		}
	}

	initEls();
	const initialName = readURL();
	initListEvents();
	initFileSearch();

	if (initialName) {
		loadDetail(initialName);
	} else {
		loadBranch();
	}

	if ('popstate' in window) {
		window.addEventListener('popstate', () => {
			const name = readURL();
			if (name) loadDetail(name);
			else { showDetail(); if (!state.records.length) loadBranch(); else render(); }
		});
	}
})();
