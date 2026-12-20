// Package database metadata generator for silenlinux.org.
//
// Fetches the signed SPK repository indexes published by
// github.com/SilenLinux/packages, verifies their Ed25519 signatures
// against the trusted Silen repository public key, extracts package
// metadata and file manifests from the published .spk archives, and
// writes branch-specific JSON metadata for the client-side package
// database. Unchanged archives are not re-downloaded: previously
// generated detail files (committed to the website repo) serve as the
// cache keyed by archive SHA-256.
package main

import (
	"archive/tar"
	"bytes"
	"crypto/ed25519"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/klauspost/compress/zstd"
	"github.com/pelletier/go-toml/v2"
)

// Trusted Silen repository Ed25519 public key (raw 32 bytes, hex).
// Public verification key only. No private key or credential is ever
// used or stored by this generator.
const publicKeyHex = "c5ca158421525c5477527f5991718636b93e0d8cac33c268cce777a2c925ffe5"

var publicKey ed25519.PublicKey

type branchConfig struct {
	id       string
	name     string
	indexURL string
}

var branches = []branchConfig{
	{id: "main", name: "Main", indexURL: "https://github.com/SilenLinux/packages/releases/latest/download/index.signed"},
	{id: "testing", name: "Testing", indexURL: "https://raw.githubusercontent.com/SilenLinux/packages/index-testing/index.signed"},
	{id: "experimental", name: "Experimental", indexURL: "https://raw.githubusercontent.com/SilenLinux/packages/index-experimental/index.signed"},
}

var recipeDir string

// recipeMap maps package name -> recipe category (core/desktop/extra).
var recipeMap map[string]string

const (
	dataDir         = "packages/data"
	searchDir       = "packages/data/search"
	downloadTimeout = 300 * time.Second
	workers         = 8
)

type indexRecord struct {
	Name     string
	Version  string
	Release  string
	Arch     string
	Depends  []string
	Filename string
	SHA256   string
	URL      string
}

type archiveMetadata struct {
	Name          string   `toml:"name"`
	Version       string   `toml:"version"`
	Release       int      `toml:"release"`
	Architecture  string   `toml:"architecture"`
	Description   string   `toml:"description"`
	License       string   `toml:"license"`
	UpstreamURL   string   `toml:"upstream_url"`
	Depends       []string `toml:"depends"`
	BuildDepends  []string `toml:"build_depends"`
	InstalledSize int64    `toml:"installed_size"`
}

type packageDetail struct {
	Name           string   `json:"name"`
	Version        string   `json:"version"`
	Release        int      `json:"release"`
	Arch           string   `json:"arch"`
	Branch         string   `json:"branch"`
	Description    string   `json:"description,omitempty"`
	License        string   `json:"license,omitempty"`
	UpstreamURL    string   `json:"upstream_url,omitempty"`
	Depends        []string `json:"depends,omitempty"`
	BuildDepends   []string `json:"build_depends,omitempty"`
	InstalledSize  int64    `json:"installed_size,omitempty"`
	Filename       string   `json:"filename"`
	SHA256         string   `json:"sha256"`
	URL            string   `json:"url"`
	DownloadSize   int64    `json:"download_size,omitempty"`
	ArchiveSHA256  string   `json:"archive_sha256"`
	ReverseDepends []string `json:"reverse_depends,omitempty"`
	FileCount      int      `json:"file_count,omitempty"`
	MetadataOK     bool     `json:"metadata_ok"`
	RecipeURL      string   `json:"recipe_url,omitempty"`
}

type indexPage struct {
	Branch   string            `json:"branch"`
	Count    int               `json:"count"`
	Packages []indexRecordJSON `json:"packages"`
}

type indexRecordJSON struct {
	Name     string   `json:"name"`
	Version  string   `json:"version"`
	Release  string   `json:"release"`
	Arch     string   `json:"arch"`
	Depends  []string `json:"depends,omitempty"`
	Filename string   `json:"filename"`
	SHA256   string   `json:"sha256"`
	URL      string   `json:"url"`
}

type searchPackage struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Branch      string `json:"branch"`
}

type syncStatus struct {
	LastSync string                  `json:"last_sync"`
	Branches map[string]branchStatus `json:"branches"`
}

type branchStatus struct {
	Available bool   `json:"available"`
	Count     int    `json:"count,omitempty"`
	Error     string `json:"error,omitempty"`
}

func main() {
	flag.StringVar(&recipeDir, "recipes", "", "path to checked-out Silen packages repository (for SPKBUILD recipe links)")
	flag.Parse()

	keyBytes, err := hex.DecodeString(publicKeyHex)
	if err != nil {
		fatal("decode public key: %v", err)
	}
	publicKey = ed25519.PublicKey(keyBytes)

	if recipeDir != "" {
		recipeMap = buildRecipeMap(recipeDir)
	}

	if err := os.MkdirAll(searchDir, 0o755); err != nil {
		fatal("create search dir: %v", err)
	}

	sync := syncStatus{
		LastSync: time.Now().UTC().Format(time.RFC3339),
		Branches: map[string]branchStatus{},
	}

	for _, b := range branches {
		sync.Branches[b.id] = syncBranch(b)
		if sync.Branches[b.id].Available {
			fmt.Printf("branch %s: %d packages\n", b.id, sync.Branches[b.id].Count)
		} else {
			fmt.Printf("branch %s: unavailable (%s)\n", b.id, sync.Branches[b.id].Error)
		}
	}

	if err := writeJSON(filepath.Join(dataDir, "sync.json"), sync); err != nil {
		fatal("write sync.json: %v", err)
	}
	if err := writeSearchIndexes(); err != nil {
		fatal("write search indexes: %v", err)
	}
	if err := writeEmbeddedBundle(); err != nil {
		fatal("write embedded bundle: %v", err)
	}
	fmt.Println("sync complete")
}

func fatal(format string, args ...any) {
	fmt.Fprintf(os.Stderr, "gen-packages: "+format+"\n", args...)
	os.Exit(1)
}

func fetch(url string) ([]byte, error) {
	client := &http.Client{Timeout: downloadTimeout}
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "*/*")
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil, errors.New("not found (404)")
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	return io.ReadAll(resp.Body)
}

func verifyIndex(content []byte) error {
	nl := strings.IndexByte(string(content), '\n')
	if nl < 0 {
		return errors.New("index has no signature line")
	}
	sigHex := strings.TrimSpace(string(content[:nl]))
	sig, err := hex.DecodeString(sigHex)
	if err != nil {
		return fmt.Errorf("decode signature: %v", err)
	}
	if len(sig) != ed25519.SignatureSize {
		return fmt.Errorf("bad signature size: %d", len(sig))
	}
	if !ed25519.Verify(publicKey, content[nl+1:], sig) {
		return errors.New("signature verification failed")
	}
	return nil
}

func parseIndex(content []byte) ([]indexRecord, error) {
	nl := strings.IndexByte(string(content), '\n')
	if nl < 0 {
		return nil, errors.New("index has no signature line")
	}
	signed := content[nl+1:]
	lines := strings.Split(string(signed), "\n")
	li := 0
	if li < len(lines) && strings.HasPrefix(lines[li], "SPK") {
		li++
	}
	var records []indexRecord
	var rec indexRecord
	flush := func() {
		if rec.Name != "" {
			records = append(records, rec)
		}
		rec = indexRecord{}
	}
	for ; li < len(lines); li++ {
		line := strings.TrimSpace(lines[li])
		if line == "" {
			flush()
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		v = strings.Trim(v, "\"")
		switch strings.TrimSpace(k) {
		case "name":
			rec.Name = v
		case "version":
			rec.Version = v
		case "release":
			rec.Release = v
		case "arch":
			rec.Arch = v
		case "depends":
			rec.Depends = nonEmptyFields(v)
		case "filename":
			rec.Filename = v
		case "sha256":
			rec.SHA256 = v
		case "url":
			rec.URL = v
		}
	}
	flush()
	return records, nil
}

func nonEmptyFields(s string) []string {
	if s == "" {
		return nil
	}
	var out []string
	for _, f := range strings.Fields(s) {
		if f != "" {
			out = append(out, f)
		}
	}
	return out
}

func syncBranch(b branchConfig) branchStatus {
	status := branchStatus{}

	content, err := fetch(b.indexURL)
	if err != nil {
		if strings.Contains(err.Error(), "404") {
			status.Available = false
			status.Error = "repository index not published"
			return status
		}
		status.Available = false
		status.Error = err.Error()
		return status
	}
	if err := verifyIndex(content); err != nil {
		status.Available = false
		status.Error = "signature verification failed: " + err.Error()
		return status
	}
	records, err := parseIndex(content)
	if err != nil {
		status.Available = false
		status.Error = "parse index: " + err.Error()
		return status
	}

	branchDir := filepath.Join(dataDir, b.id)
	if err := os.MkdirAll(branchDir, 0o755); err != nil {
		fatal("create branch dir: %v", err)
	}
	if err := os.MkdirAll(filepath.Join(branchDir, "files"), 0o755); err != nil {
		fatal("create files dir: %v", err)
	}
	cacheDir := filepath.Join(dataDir, "cache")
	if err := os.MkdirAll(cacheDir, 0o755); err != nil {
		fatal("create cache dir: %v", err)
	}

	// Load cached detail files keyed by package name.
	cache := map[string]packageDetail{}
	entries, err := os.ReadDir(branchDir)
	if err == nil {
		for _, e := range entries {
			if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
				continue
			}
			raw, err := os.ReadFile(filepath.Join(branchDir, e.Name()))
			if err != nil {
				continue
			}
			var d packageDetail
			if json.Unmarshal(raw, &d) == nil && d.Name != "" {
				cache[d.Name] = d
			}
		}
	}

	// Split records into cached (unchanged archive) and to-download.
	var todo []indexRecord
	cachedPos := map[int]packageDetail{}
	for i, rec := range records {
		d, ok := cache[rec.Name]
		releaseOK := false
		if rel, err := strconv.Atoi(rec.Release); err == nil {
			releaseOK = d.Release == rel
		}
		if ok && d.ArchiveSHA256 == rec.SHA256 && d.Version == rec.Version && releaseOK {
			d.Branch = b.id
			cachedPos[i] = d
		} else {
			todo = append(todo, rec)
		}
	}

	type job struct {
		pos int
		rec indexRecord
	}
	type result struct {
		pos    int
		rec    indexRecord
		detail packageDetail
		files  []string
		err    error
	}

	jobs := make(chan job, len(todo))
	for i, rec := range todo {
		jobs <- job{pos: i, rec: rec}
	}
	close(jobs)

	results := make(chan result, len(todo))
	var wg sync.WaitGroup
	for w := 0; w < workers; w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := range jobs {
				detail, files, err := fetchArchive(cacheDir, b.id, j.rec, cache[j.rec.Name])
				results <- result{pos: j.pos, rec: j.rec, detail: detail, files: files, err: err}
			}
		}()
	}
	go func() {
		wg.Wait()
		close(results)
	}()

	details := make([]packageDetail, len(records))
	fileLists := map[string][]string{} // name -> file list
	for i, d := range cachedPos {
		details[i] = d
	}
	todoResults := map[int]result{}
	var fetchErrors []string
	for r := range results {
		if r.err != nil {
			fetchErrors = append(fetchErrors, fmt.Sprintf("  %s/%s: archive fetch failed: %v", b.id, r.rec.Name, r.err))
			todoResults[r.pos] = result{pos: r.pos, err: r.err}
			continue
		}
		todoResults[r.pos] = r
	}
	for _, e := range fetchErrors {
		fmt.Println(e)
	}
	ti := 0
	for i, rec := range records {
		if _, ok := cachedPos[i]; ok {
			continue
		}
		r := todoResults[ti]
		ti++
		if r.err != nil {
			if d, ok := cache[rec.Name]; ok {
				details[i] = d
			} else {
				details[i] = packageDetail{
					Name:       rec.Name,
					Version:    rec.Version,
					Release:    0,
					Arch:       rec.Arch,
					Branch:     b.id,
					Depends:    rec.Depends,
					Filename:   rec.Filename,
					SHA256:     rec.SHA256,
					URL:        rec.URL,
					MetadataOK: false,
				}
				if rel, err := strconv.Atoi(rec.Release); err == nil {
					details[i].Release = rel
				}
			}
			continue
		}
		d := r.detail
		d.Branch = b.id
		details[i] = d
		if len(r.files) > 0 {
			fileLists[d.Name] = r.files
		}
	}

	// Reverse dependencies.
	reverse := map[string]map[string]bool{}
	for _, d := range details {
		if d.Name == "" {
			continue
		}
		for _, dep := range d.Depends {
			if reverse[dep] == nil {
				reverse[dep] = map[string]bool{}
			}
			reverse[dep][d.Name] = true
		}
	}
	for i, d := range details {
		if d.Name == "" {
			continue
		}
		rev := reverse[d.Name]
		rd := make([]string, 0, len(rev))
		for p := range rev {
			rd = append(rd, p)
		}
		sort.Strings(rd)
		details[i].ReverseDepends = rd
	}

	// Sort records+details by name for stable output.
	order := orderByName(records, details)
	sort.Sort(order)
	records = order.records
	details = order.details

	newNames := map[string]bool{}
	for _, rec := range records {
		newNames[rec.Name] = true
	}

	// Write detail JSONs and per-package file lists.
	for _, d := range details {
		if d.Name == "" {
			continue
		}
		if err := writeJSON(filepath.Join(branchDir, d.Name+".json"), d); err != nil {
			fatal("write detail %s: %v", d.Name, err)
		}
		if files, ok := fileLists[d.Name]; ok {
			if err := writeJSON(filepath.Join(branchDir, "files", d.Name+".json"), files); err != nil {
				fatal("write file list %s: %v", d.Name, err)
			}
		}
	}

	// Remove detail and file-list JSONs for packages no longer in the index.
	removeStale := func(dir string) {
		ents, err := os.ReadDir(dir)
		if err != nil {
			return
		}
		for _, e := range ents {
			if e.IsDir() || !strings.HasSuffix(e.Name(), ".json") {
				continue
			}
			name := strings.TrimSuffix(e.Name(), ".json")
			if !newNames[name] {
				os.Remove(filepath.Join(dir, e.Name()))
			}
		}
	}
	removeStale(branchDir)
	removeStale(filepath.Join(branchDir, "files"))

	// Index page (listing metadata only).
	page := indexPage{Branch: b.id, Count: len(records), Packages: []indexRecordJSON{}}
	for _, rec := range records {
		page.Packages = append(page.Packages, indexRecordJSON{
			Name:     rec.Name,
			Version:  rec.Version,
			Release:  rec.Release,
			Arch:     rec.Arch,
			Depends:  rec.Depends,
			Filename: rec.Filename,
			SHA256:   rec.SHA256,
			URL:      rec.URL,
		})
	}
	if err := writeJSON(filepath.Join(branchDir, "index.json"), page); err != nil {
		fatal("write index.json: %v", err)
	}

	return branchStatus{Available: true, Count: len(records)}
}

type namedSlice struct {
	records []indexRecord
	details []packageDetail
}

func (s namedSlice) Len() int { return len(s.records) }
func (s namedSlice) Swap(i, j int) {
	s.records[i], s.records[j] = s.records[j], s.records[i]
	s.details[i], s.details[j] = s.details[j], s.details[i]
}
func (s namedSlice) Less(i, j int) bool { return s.records[i].Name < s.records[j].Name }

func orderByName(records []indexRecord, details []packageDetail) namedSlice {
	return namedSlice{records: records, details: details}
}

func recordDependsByName(records []indexRecord, name string) []string {
	for _, rec := range records {
		if rec.Name == name {
			return rec.Depends
		}
	}
	return nil
}

func buildRecipeMap(dir string) map[string]string {
	out := map[string]string{}
	filepath.Walk(dir, func(path string, info os.FileInfo, err error) error {
		if err != nil || info.IsDir() || info.Name() != "SPKBUILD" {
			return nil
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			return nil
		}
		var name string
		for _, line := range strings.Split(string(raw), "\n") {
			line = strings.TrimSpace(line)
			k, v, ok := strings.Cut(line, "=")
			if !ok || strings.TrimSpace(k) != "name" {
				continue
			}
			name = strings.Trim(v, "\"")
			break
		}
		if name == "" {
			return nil
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil {
			return nil
		}
		parts := strings.Split(rel, string(filepath.Separator))
		if len(parts) >= 2 {
			out[name] = parts[0]
		}
		return nil
	})
	return out
}

type cachedArchive struct {
	Detail       packageDetail `json:"detail"`
	Files        []string      `json:"files"`
	DownloadSize int64         `json:"download_size"`
}

func fetchArchive(cacheDir, branch string, rec indexRecord, cached packageDetail) (packageDetail, []string, error) {
	// Global archive cache keyed by archive SHA-256: branches share
	// published archives, so an archive extracted once is never
	// downloaded again even across repository branches.
	cacheFile := filepath.Join(cacheDir, rec.SHA256+".json")
	if raw, err := os.ReadFile(cacheFile); err == nil {
		var ca cachedArchive
		if json.Unmarshal(raw, &ca) == nil && ca.Detail.Name != "" {
			d := ca.Detail
			d.Filename = rec.Filename
			d.URL = rec.URL
			d.Branch = branch
			return d, ca.Files, nil
		}
	}
	body, err := fetch(rec.URL)
	if err != nil {
		return packageDetail{}, nil, err
	}
	zr, err := zstd.NewReader(bytes.NewReader(body))
	if err != nil {
		return packageDetail{}, nil, fmt.Errorf("zstd: %v", err)
	}
	defer zr.Close()
	tr := tar.NewReader(zr)

	var meta archiveMetadata
	var manifest []byte
	gotMeta, gotManifest := false, false
	var files []string

	for {
		h, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return packageDetail{}, nil, fmt.Errorf("tar: %v", err)
		}
		switch h.Name {
		case "metadata.toml":
			if gotMeta {
				return packageDetail{}, nil, errors.New("duplicate metadata.toml")
			}
			raw, err := io.ReadAll(tr)
			if err != nil {
				return packageDetail{}, nil, err
			}
			if err := toml.Unmarshal(raw, &meta); err != nil {
				return packageDetail{}, nil, fmt.Errorf("metadata.toml: %v", err)
			}
			gotMeta = true
		case "manifest.sha256":
			if gotManifest {
				return packageDetail{}, nil, errors.New("duplicate manifest.sha256")
			}
			manifest, err = io.ReadAll(tr)
			if err != nil {
				return packageDetail{}, nil, err
			}
			gotManifest = true
			for _, line := range strings.Split(string(manifest), "\n") {
				line = strings.TrimSpace(line)
				if line == "" {
					continue
				}
				_, path, ok := strings.Cut(line, "  ")
				if ok && path != "" {
					files = append(files, path)
				}
			}
		default:
			// payload entries are skipped; we only need metadata + manifest
			if h.Typeflag == tar.TypeReg {
				io.Copy(io.Discard, tr)
			}
		}
		if gotMeta && gotManifest {
			break
		}
	}

	if !gotMeta {
		return packageDetail{}, nil, errors.New("archive lacks metadata.toml")
	}

	detail := packageDetail{
		Name:          meta.Name,
		Version:       meta.Version,
		Release:       meta.Release,
		Arch:          meta.Architecture,
		Description:   meta.Description,
		License:       meta.License,
		UpstreamURL:   meta.UpstreamURL,
		Depends:       meta.Depends,
		BuildDepends:  meta.BuildDepends,
		InstalledSize: meta.InstalledSize,
		Filename:      rec.Filename,
		SHA256:        rec.SHA256,
		URL:           rec.URL,
		DownloadSize:  int64(len(body)),
		ArchiveSHA256: rec.SHA256,
		MetadataOK:    true,
		FileCount:     len(files),
	}
	if cat, ok := recipeMap[meta.Name]; ok {
		detail.RecipeURL = "https://github.com/SilenLinux/packages/tree/main/" + cat + "/" + meta.Name + "/SPKBUILD"
	}
	if gotManifest {
		sort.Strings(files)
		detail.FileCount = len(files)
	}

	ca := cachedArchive{Detail: detail, Files: files}
	if raw, err := json.Marshal(ca); err == nil {
		os.WriteFile(cacheFile, raw, 0o644)
	}

	return detail, files, nil
}

func writeJSON(path string, v any) error {
	raw, err := json.MarshalIndent(v, "", "\t")
	if err != nil {
		return err
	}
	raw = append(raw, '\n')
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func writeSearchIndexes() error {
	type fileEntry struct {
		path string
		pkg  string // "branch:name"
	}
	var packages []searchPackage
	var files []fileEntry

	entries, err := os.ReadDir(dataDir)
	if err != nil {
		return err
	}
	for _, e := range entries {
		if !e.IsDir() || e.Name() == "search" {
			continue
		}
		branch := e.Name()
		indexRaw, err := os.ReadFile(filepath.Join(dataDir, branch, "index.json"))
		if err != nil {
			continue
		}
		var page indexPage
		if err := json.Unmarshal(indexRaw, &page); err != nil {
			continue
		}
		detailIndex := map[string]packageDetail{}
		for _, rec := range page.Packages {
			var d packageDetail
			raw, err := os.ReadFile(filepath.Join(dataDir, branch, rec.Name+".json"))
			if err == nil {
				json.Unmarshal(raw, &d)
			}
			if d.Name == "" {
				d = packageDetail{Name: rec.Name, Version: rec.Version, Release: 0, Arch: rec.Arch, Branch: branch, Depends: rec.Depends, Filename: rec.Filename, SHA256: rec.SHA256, URL: rec.URL}
				if rel, err := strconv.Atoi(rec.Release); err == nil {
					d.Release = rel
				}
			}
			d.Branch = branch
			detailIndex[rec.Name] = d
			packages = append(packages, searchPackage{Name: rec.Name, Description: d.Description, Branch: branch})
		}

		dir := filepath.Join(dataDir, branch, "files")
		ents, err := os.ReadDir(dir)
		if err != nil {
			continue
		}
		for _, fe := range ents {
			if fe.IsDir() || !strings.HasSuffix(fe.Name(), ".json") {
				continue
			}
			raw, err := os.ReadFile(filepath.Join(dir, fe.Name()))
			if err != nil {
				continue
			}
			var paths []string
			if json.Unmarshal(raw, &paths) != nil {
				continue
			}
			name := strings.TrimSuffix(fe.Name(), ".json")
			for _, p := range paths {
				files = append(files, fileEntry{path: p, pkg: branch + ":" + name})
			}
		}
	}

	sort.Slice(packages, func(i, j int) bool {
		if packages[i].Branch != packages[j].Branch {
			return packages[i].Branch < packages[j].Branch
		}
		return packages[i].Name < packages[j].Name
	})
	sort.Slice(files, func(i, j int) bool {
		if files[i].path != files[j].path {
			return files[i].path < files[j].path
		}
		return files[i].pkg < files[j].pkg
	})

	// Collapse file entries into path -> packages map.
	fileMap := map[string][]string{}
	for _, fe := range files {
		fileMap[fe.path] = append(fileMap[fe.path], fe.pkg)
	}
	for k := range fileMap {
		sort.Strings(fileMap[k])
	}

	if err := writeJSON(filepath.Join(searchDir, "packages.json"), packages); err != nil {
		return err
	}
	return writeJSON(filepath.Join(searchDir, "files.json"), fileMap)
}

type embeddedBranch struct {
	Index   indexPage                `json:"index"`
	Details map[string]packageDetail `json:"details"`
}

type embeddedBundle struct {
	Sync           syncStatus                `json:"sync"`
	Branches       map[string]embeddedBranch `json:"branches"`
	SearchPackages []searchPackage           `json:"search_packages"`
	Files          map[string][]string       `json:"files"`
}

// writeEmbeddedBundle writes a JavaScript bundle with all package indexes,
// descriptions, details and file mappings so the package pages can render
// instantly and still work when opened directly from disk without a web
// server. The bundle is regenerated on every repository sync.
func writeEmbeddedBundle() error {
	bundle := embeddedBundle{
		Branches:       map[string]embeddedBranch{},
		SearchPackages: []searchPackage{},
		Files:          map[string][]string{},
	}

	syncRaw, err := os.ReadFile(filepath.Join(dataDir, "sync.json"))
	if err != nil {
		return err
	}
	if err := json.Unmarshal(syncRaw, &bundle.Sync); err != nil {
		return err
	}

	searchRaw, err := os.ReadFile(filepath.Join(searchDir, "packages.json"))
	if err == nil {
		json.Unmarshal(searchRaw, &bundle.SearchPackages)
	}
	filesRaw, err := os.ReadFile(filepath.Join(searchDir, "files.json"))
	if err == nil {
		json.Unmarshal(filesRaw, &bundle.Files)
	}

	entries, err := os.ReadDir(dataDir)
	if err != nil {
		return err
	}
	for _, e := range entries {
		if !e.IsDir() || e.Name() == "search" || e.Name() == "cache" {
			continue
		}
		branch := e.Name()
		indexRaw, err := os.ReadFile(filepath.Join(dataDir, branch, "index.json"))
		if err != nil {
			continue
		}
		var page indexPage
		if err := json.Unmarshal(indexRaw, &page); err != nil {
			continue
		}
		details := map[string]packageDetail{}
		branchDir := filepath.Join(dataDir, branch)
		files, err := os.ReadDir(branchDir)
		if err == nil {
			for _, f := range files {
				if f.IsDir() || !strings.HasSuffix(f.Name(), ".json") || f.Name() == "index.json" {
					continue
				}
				raw, err := os.ReadFile(filepath.Join(branchDir, f.Name()))
				if err != nil {
					continue
				}
				var d packageDetail
				if json.Unmarshal(raw, &d) == nil && d.Name != "" {
					details[d.Name] = d
				}
			}
		}
		bundle.Branches[branch] = embeddedBranch{Index: page, Details: details}
	}

	raw, err := json.Marshal(bundle)
	if err != nil {
		return err
	}
	out := append([]byte("window.SILEN_PACKAGE_BUNDLE = "), raw...)
	out = append(out, []byte(";\n")...)
	return os.WriteFile(filepath.Join(dataDir, "bundle.js"), out, 0o644)
}
