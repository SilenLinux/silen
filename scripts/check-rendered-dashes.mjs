#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const prohibited = new Map([
	[0x2013, 'en dash'],
	[0x2014, 'em dash'],
	[0x2015, 'horizontal bar'],
	[0x2e3a, 'two-em dash'],
	[0x2e3b, 'three-em dash']
]);
const mimeTypes = new Map([
	['.css', 'text/css; charset=utf-8'],
	['.html', 'text/html; charset=utf-8'],
	['.js', 'text/javascript; charset=utf-8'],
	['.json', 'application/json; charset=utf-8'],
	['.png', 'image/png'],
	['.svg', 'image/svg+xml'],
	['.webp', 'image/webp']
]);
const args = process.argv.slice(2);
const explicitUrl = args.find((arg) => /^https?:\/\//.test(arg));
const root = resolve(args.find((arg) => !/^https?:\/\//.test(arg)) || process.cwd());

function findBrowser() {
	const candidates = [];
	if (process.env.CHROME_BIN) candidates.push(process.env.CHROME_BIN);
	for (const name of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome']) {
		const found = spawnSync('which', [name], { encoding: 'utf8' });
		if (found.status === 0) candidates.push(found.stdout.trim());
	}
	const cache = join(homedir(), '.cache', 'ms-playwright');
	if (existsSync(cache)) {
		for (const entry of readdirSync(cache)) {
			if (entry.startsWith('chromium-')) {
				candidates.push(join(cache, entry, 'chrome-linux64', 'chrome'));
				candidates.push(join(cache, entry, 'chrome-linux', 'chrome'));
			}
			if (entry.startsWith('chromium_headless_shell-')) {
				candidates.push(join(cache, entry, 'chrome-linux', 'headless_shell'));
				candidates.push(join(cache, entry, 'chrome-linux64', 'headless_shell'));
			}
		}
	}
	return candidates.find((candidate) => candidate && existsSync(candidate));
}

function startServer() {
	return new Promise((resolveServer, reject) => {
		const server = createServer((request, response) => {
			let pathname;
			try {
				pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
			} catch (error) {
				response.writeHead(400);
				response.end('Bad request');
				return;
			}
			let file = resolve(root, `.${pathname}`);
			if (file !== root && !file.startsWith(root + sep)) {
				response.writeHead(403);
				response.end('Forbidden');
				return;
			}
			try {
				if (statSync(file).isDirectory()) file = join(file, 'index.html');
				const body = readFileSync(file);
				response.writeHead(200, {
					'Content-Type': mimeTypes.get(extname(file).toLowerCase()) || 'application/octet-stream'
				});
				response.end(body);
			} catch (error) {
				response.writeHead(404);
				response.end('Not found');
			}
		});
		server.on('error', reject);
		server.listen(0, '127.0.0.1', () => resolveServer(server));
	});
}

function dumpRenderedDom(browser, url) {
	const profile = mkdtempSync(join(tmpdir(), 'silen-render-'));
	const argumentsList = [
		'--headless',
		'--no-sandbox',
		'--disable-gpu',
		'--disable-dev-shm-usage',
		`--user-data-dir=${profile}`,
		'--virtual-time-budget=3000',
		'--dump-dom',
		url
	];
	return new Promise((resolveDom, reject) => {
		const child = spawn(browser, argumentsList, { stdio: ['ignore', 'pipe', 'pipe'] });
		let stdout = '';
		let stderr = '';
		const timer = setTimeout(() => {
			child.kill('SIGKILL');
			reject(new Error('Timed out waiting for the browser'));
		}, 30000);
		child.stdout.on('data', (chunk) => {
			stdout += chunk;
		});
		child.stderr.on('data', (chunk) => {
			stderr += chunk;
			if (stderr.length > 4000) stderr = stderr.slice(-4000);
		});
		child.on('error', (error) => {
			clearTimeout(timer);
			rmSync(profile, { recursive: true, force: true });
			reject(error);
		});
		child.on('close', (code) => {
			clearTimeout(timer);
			rmSync(profile, { recursive: true, force: true });
			if (code !== 0) {
				reject(new Error(`Browser exited with code ${code}\n${stderr.trim()}`));
				return;
			}
			resolveDom(stdout);
		});
	});
}

const browser = findBrowser();
if (!browser) {
	console.error('Rendered dash check failed: no Chromium-based browser found. Set CHROME_BIN to a browser executable.');
	process.exit(2);
}

let server;
let url = explicitUrl;
if (!url) {
	server = await startServer();
	const address = server.address();
	url = `http://127.0.0.1:${address.port}/?intro=off`;
} else if (!url.includes('intro=')) {
	url += `${url.includes('?') ? '&' : '?'}intro=off`;
}

try {
	const dom = await dumpRenderedDom(browser, url);
	const issues = [];
	for (let index = 0; index < dom.length; ) {
		const codePoint = dom.codePointAt(index);
		const label = prohibited.get(codePoint);
		if (label) {
			const start = Math.max(0, index - 40);
			const end = Math.min(dom.length, index + 41);
			issues.push({
				index,
				label,
				excerpt: dom.slice(start, end).replace(/\s+/g, ' ')
			});
		}
		index += codePoint > 0xffff ? 2 : 1;
	}

	for (const issue of issues) {
		console.error(`rendered DOM:${issue.index} ${issue.label}: ${issue.excerpt}`);
	}

	if (issues.length) {
		console.error(`Rendered dash check failed: ${issues.length} prohibited character${issues.length === 1 ? '' : 's'} found in rendered DOM.`);
		process.exitCode = 1;
	} else {
		console.log(`Rendered dash check passed: no prohibited characters found in rendered DOM (${dom.length} characters scanned).`);
	}
} finally {
	if (server) await new Promise((resolveClose) => server.close(resolveClose));
}
