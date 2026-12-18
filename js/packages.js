(() => {
	'use strict';

	const BASE = 'packages/data';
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
		if (branch && ['main', 'testing', 'experimental'].includes(branch)) {
			state.branch = branch;
			if (els.branch) els.branch.value = branch;
		}
		return name;
	}

	function syncMeta(sync) {
		if (!sync) return;
		const b = sync.branches[state.branch];
		if (els.count) els.count.textContent = b ? b.count : '?';
		if (els.synced && sync.last_sync) {
			els.synced.textContent = 'Synced ' + new Date(sync.last_sync).toUTCString();
		}
		if (b && !b.available) {
			els.status.textContent = 'Branch unavailable: ' + (b.error || 'unknown');
			els.status.className = 'packages-status error';
		} else if (els.status) {
			els.status.textContent = '';
		}
	}

	async function loadBranch() {
		if (els.status) { els.status.textContent = 'Loading&#8230;'; els.status.className = 'packages-status'; }
		let sync = null;
		try {
			const [idxRes, syncRes] = await Promise.all([
				fetch(`${BASE}/${state.branch}/index.json`),
				fetch(`${BASE}/sync.json`)
			]);
			if (!idxRes.ok) throw new Error('index unavailable');
			const index = await idxRes.json();
			state.records = index.packages || [];
			if (syncRes.ok) sync = await syncRes.json();
		} catch (error) {
			if (els.status) {
				els.status.textContent = 'Unable to load package index.';
				els.status.className = 'packages-status error';
			}
			render();
			return;
		}
		state.page = 1;
		syncMeta(sync);
		render();
	}

	function matchQuery(rec) {
		const q = state.query;
		if (!q) return true;
		const hay = (rec.name + ' ' + (rec.version || '') + ' ' + (rec.depends || []).join(' ')).toLowerCase();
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
			a.addEventListener('click', (e) => {
				e.preventDefault();
				if (p !== state.page) { state.page = p; render(); }
			});
			els.pagination.appendChild(a);
		};
		show(1, 'First');
		const lo = Math.max(1, state.page - 2), hi = Math.min(pages, state.page + 2);
		if (lo > 1) { const d = document.createElement('span'); d.textContent = '&#8230;'; d.style.padding='0 8px'; d.style.color='var(--muted)'; d.style.fontSize='13px'; els.pagination.appendChild(d); }
		for (let p = lo; p <= hi; p++) show(p, String(p));
		if (hi < pages) { const d = document.createElement('span'); d.textContent = '&#8230;'; d.style.padding='0 8px'; d.style.color='var(--muted)'; d.style.fontSize='13px'; els.pagination.appendChild(d); }
		show(pages, 'Last');
	}

	function updateSortButtons() {
		if (!els.sort) return;
		for (const btn of els.sort.querySelectorAll('.packages-sort-btn')) {
			const active = btn.dataset.sort === state.sort && btn.dataset.dir === state.dir;
			btn.classList.toggle('is-active', active);
			btn.querySelector('.packages-sort-arrow').textContent =
				active ? (state.dir === 'asc' ? '&#9660;' : '&#9654;') : '&#9654;';
		}
	}

	async function loadDetail(name) {
		if (!els.detailContent) return;
		els.detailSection.hidden = false;
		els.detailInner.hidden = false;
		els.detailContent.hidden = true;
		els.detailError.hidden = true;
		els.detailLoading.hidden = false;
		window.scrollTo({ top: 0, behavior: 'smooth' });

		try {
			const res = await fetch(`${BASE}/${state.branch}/${name}.json`);
			if (!res.ok) throw new Error('package not found');
			const d = await res.json();
			state.details[name] = d;
			renderDetail(d);
		} catch (error) {
			els.detailLoading.hidden = true;
			els.detailError.hidden = false;
			els.detailError.textContent = 'Unable to load package details.';
		}
	}

	function formatSize(bytes) {
		if (bytes == null || bytes <= 0) return '—';
		const units = ['B', 'kB', 'MB', 'GB'];
		let i = 0, v = bytes;
		while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
		return v.toFixed(i === 0 ? 0 : 1) + ' ' + units[i];
	}

	function depLink(text) {
		return `<a class="packages-dep-link" href="?name=${esc(text)}&branch=${esc(state.branch)}">${esc(text)}</a>`;
	}

	function renderDetail(d) {
		if (!els.detailContent) return;
		els.detailLoading.hidden = true;
		els.detailContent.hidden = false;

		const depends = (d.depends || []).map(depLink).join(', ') || '—';
		const buildDepends = (d.build_depends || []).map(depLink).join(', ') || 'None';
		const reverse = (d.reverse_depends || []).map(depLink).join(', ') || '—';

		let html = `
			<h2 class="packages-detail-title">${esc(d.name)}</h2>
			<p class="packages-detail-sub">${esc(d.version)}-${esc(d.release)} &bull; ${esc(d.arch)} &bull; ${esc(d.branch)}</p>

			<div class="packages-detail-meta">
				<span>${esc(d.arch)}</span>
				<span>${esc(d.branch)}</span>
				<span>${d.license ? esc(d.license) : '—'}</span>
				${d.download_size ? `<span>Download ${formatSize(d.download_size)}</span>` : ''}
				${d.installed_size ? `<span>Installed ${formatSize(d.installed_size)}</span>` : ''}
				${d.file_count ? `<span>${d.file_count} files</span>` : ''}
			</div>

			${d.description ? `<p class="packages-detail-spec"><strong>Description.</strong> ${esc(d.description)}</p>` : ''}
			${d.license ? `<p class="packages-detail-spec"><strong>License.</strong> ${esc(d.license)}</p>` : ''}
			${d.upstream_url ? `<p class="packages-detail-spec"><strong>Upstream.</strong> <a href="${esc(d.upstream_url)}" target="_blank" rel="noopener">${esc(d.upstream_url)}</a></p>` : ''}
			${d.recipe_url ? `<p class="packages-detail-spec"><strong>Recipe.</strong> <a href="${esc(d.recipe_url)}" target="_blank" rel="noopener">SPKBUILD on GitHub</a></p>` : ''}
			${d.url ? `<p class="packages-detail-spec"><strong>Package archive.</strong> <a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.filename)}</a> <span style="color:var(--faint);">(${esc(d.sha256)})</span></p>` : ''}
			${d.sha256 ? `<p class="packages-detail-spec"><strong>SHA-256.</strong> <code>${esc(d.sha256)}</code></p>` : ''}
		`;

		const depsSection = `
			<div class="packages-detail-spec">
				<h3>Dependencies</h3>
				<p>${depends}</p>
				<h3>Build dependencies</h3>
				<p>${buildDepends}</p>
				<h3>Required by</h3>
				<p>${reverse}</p>
			</div>
		`;
		html += depsSection;

		html += `
			<div class="packages-install">
				<p class="packages-detail-spec"><strong>Install.</strong></p>
				<div class="packages-cmd">
					<code>sudo spk get ${esc(d.name)}</code>
					<button class="packages-copy" id="pkg-copy" type="button" aria-label="Copy install command">Copy</button>
				</div>
			</div>
		`;

		els.detailContent.innerHTML = html;

		const copyBtn = id('pkg-copy');
		if (copyBtn) {
			copyBtn.addEventListener('click', () => {
				const cmd = `sudo spk get ${d.name}`;
				navigator.clipboard.writeText(cmd).then(() => {
					copyBtn.textContent = 'Copied';
					copyBtn.classList.add('copied');
					setTimeout(() => { copyBtn.textContent = 'Copy'; copyBtn.classList.remove('copied'); }, 1600);
				});
			});
		}

		// wire dependency links
		els.detailContent.querySelectorAll('.packages-dep-link').forEach((a) => {
			a.addEventListener('click', (e) => {
				e.preventDefault();
				const name = a.textContent.trim();
				loadDetail(name);
			});
		});
	}

	function showDetail() {
		if (els.detailSection) els.detailSection.hidden = true;
	}

	function initListEvents() {
		if (els.branch) {
			els.branch.addEventListener('change', () => {
				state.branch = els.branch.value;
				state.page = 1;
				const params = new URLSearchParams(window.location.search);
				params.set('branch', state.branch);
				params.delete('name');
				window.history.replaceState(null, '', '?' + params.toString());
				loadBranch();
			});
		}
		if (els.search) {
			els.search.addEventListener('input', () => {
				state.query = els.search.value.trim();
				if (els.clear) els.clear.hidden = state.query.length === 0;
				state.page = 1;
				render();
			});
		}
		if (els.clear) {
			els.clear.addEventListener('click', () => {
				els.search.value = '';
				state.query = '';
				els.clear.hidden = true;
				state.page = 1;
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
				els.detailSection.hidden = true;
				const params = new URLSearchParams(window.location.search);
				params.delete('name');
				window.history.replaceState(null, '', '?' + params.toString());
				showDetail();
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
		const matches = [];
		for (const [path, pkgs] of Object.entries(index)) {
			if (path.toLowerCase().includes(q)) {
				for (const pkg of pkgs) {
					matches.push({ path, pkg });
				}
			}
		}
		matches.sort((a, b) => a.path.localeCompare(b.path) || a.pkg.localeCompare(b.pkg));
		if (els.fileMeta) els.fileMeta.textContent = matches.length + ' match' + (matches.length === 1 ? '' : 'es');
		if (els.fileList) {
			els.fileList.innerHTML = '';
			els.fileList.hidden = false;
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
		if (els.fileEmpty) els.fileEmpty.hidden = matches.length > 0;
	}

	initEls();
	readURL();
	initListEvents();
	initFileSearch();

	const initialName = readURL();
	if (initialName) {
		loadDetail(initialName);
	} else {
		loadBranch();
	}

	if ('popstate' in window) {
		window.addEventListener('popstate', () => {
			const name = readURL();
			if (name) loadDetail(name);
			else { showDetail(); loadBranch(); }
		});
	}
})();
