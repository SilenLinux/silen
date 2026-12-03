#!/usr/bin/env node
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

const root = process.argv[2] ? resolve(process.argv[2]) : process.cwd();
const dashLabels = new Map([
	[0x2013, 'en dash'],
	[0x2014, 'em dash'],
	[0x2015, 'horizontal bar'],
	[0x2e3a, 'two-em dash'],
	[0x2e3b, 'three-em dash']
]);
const codes = [...dashLabels.keys()];
const decimalCodes = codes.map((code) => code.toString(10));
const hexCodes = codes.map((code) => code.toString(16));
const binaryExtensions = new Set([
	'.avif',
	'.gif',
	'.gz',
	'.ico',
	'.jpeg',
	'.jpg',
	'.mp4',
	'.otf',
	'.pdf',
	'.png',
	'.ttf',
	'.webm',
	'.webp',
	'.woff',
	'.woff2',
	'.zip'
]);
const skipDirectories = new Set(['.git', 'node_modules']);
const entityNames = ['mdash', 'ndash', 'horbar'];
const patterns = [
	{
		label: 'named HTML entity',
		regex: new RegExp(`&(?:${entityNames.join('|')});?`, 'gi')
	},
	{
		label: 'decimal HTML entity',
		regex: new RegExp(`&#0*(?:${decimalCodes.join('|')});?`, 'g')
	},
	{
		label: 'hex HTML entity',
		regex: new RegExp(`&#[xX]0*(?:${hexCodes.join('|')});?`, 'gi')
	},
	{
		label: 'CSS escape',
		regex: new RegExp(`\\\\0*(?:${hexCodes.join('|')})(?![0-9a-f])`, 'gi')
	},
	{
		label: 'JS or JSON unicode escape',
		regex: new RegExp(`\\\\u\\{?0*(?:${hexCodes.join('|')})\\}?`, 'gi')
	},
	{
		label: 'URL-encoded dash',
		regex: new RegExp(`%E2%(?:80%(?:93|94|95)|B8%(?:BA|BB))`, 'gi')
	}
];

function collectFiles(directory) {
	const files = [];
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		if (entry.isDirectory()) {
			if (!skipDirectories.has(entry.name)) files.push(...collectFiles(join(directory, entry.name)));
			continue;
		}
		if (!entry.isFile()) continue;
		if (binaryExtensions.has(extname(entry.name).toLowerCase())) continue;
		files.push(join(directory, entry.name));
	}
	return files;
}

function locationOf(text, index) {
	const lineStart = text.lastIndexOf('\n', index - 1) + 1;
	const lineEnd = text.indexOf('\n', index);
	const line = text.slice(0, index).split('\n').length;
	const column = index - lineStart + 1;
	const excerpt = text.slice(lineStart, lineEnd === -1 ? text.length : lineEnd).trim();
	return { line, column, excerpt };
}

function report(issues, file, index, label, text) {
	const location = locationOf(text, index);
	issues.push({
		file: relative(root, file),
		...location,
		label,
		key: `${file}:${index}:${label}`
	});
}

const files = collectFiles(root);
const issues = [];
const seen = new Set();

for (const file of files) {
	const text = readFileSync(file, 'utf8');

	for (let index = 0; index < text.length; ) {
		const codePoint = text.codePointAt(index);
		const dashLabel = dashLabels.get(codePoint);
		if (dashLabel) report(issues, file, index, dashLabel, text);
		index += codePoint > 0xffff ? 2 : 1;
	}

	for (const pattern of patterns) {
		for (const match of text.matchAll(pattern.regex)) {
			report(issues, file, match.index, pattern.label, text);
		}
	}
}

for (const issue of issues) {
	if (seen.has(issue.key)) continue;
	seen.add(issue.key);
	console.error(`${issue.file}:${issue.line}:${issue.column} ${issue.label}: ${issue.excerpt}`);
}

if (seen.size) {
	console.error(`Long-dash check failed: ${seen.size} issue${seen.size === 1 ? '' : 's'} found.`);
	process.exitCode = 1;
} else {
	console.log(`Long-dash check passed: scanned ${files.length} text files; no U+2013, U+2014, U+2015, U+2E3A, or U+2E3B characters or equivalents found.`);
}
