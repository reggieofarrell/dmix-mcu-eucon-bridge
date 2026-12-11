// Read only the dMix View preferences from a stable in-memory copy of Studio's WebView store.
package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"

	"github.com/syndtr/goleveldb/leveldb"
	"github.com/syndtr/goleveldb/leveldb/opt"
	"github.com/syndtr/goleveldb/leveldb/storage"
	"github.com/syndtr/goleveldb/leveldb/util"
)

var dbFile = regexp.MustCompile("^(?:MANIFEST-([0-9]+)|([0-9]+)\\.(ldb|sst|log))$")

func descriptor(name string) (storage.FileDesc, bool) {
	parts := dbFile.FindStringSubmatch(name)
	if parts == nil {
		return storage.FileDesc{}, false
	}
	digits := parts[1]
	typ := storage.TypeManifest
	if digits == "" {
		digits = parts[2]
		typ = storage.TypeTable
		if parts[3] == "log" {
			typ = storage.TypeJournal
		}
	}
	n, err := strconv.ParseInt(digits, 10, 64)
	return storage.FileDesc{Type: typ, Num: n}, err == nil
}

const maxStoreBytes = 64 << 20

type stamp struct {
	Size, Modified int64
	Digest         [sha256.Size]byte
}

// An open Windows journal may change before its directory entry is refreshed.
// Read mutable files through a handle, including bytes added since enumeration.
func mutableStamp(path string, limit int64) (stamp, error) {
	f, err := os.Open(path)
	if err != nil {
		return stamp{}, err
	}
	defer f.Close()
	h := sha256.New()
	n, err := io.Copy(h, io.LimitReader(f, limit+1))
	if err != nil {
		return stamp{}, err
	}
	if n > limit {
		return stamp{}, errors.New("Studio settings exceed reader capacity")
	}
	st := stamp{Size: n}
	copy(st.Digest[:], h.Sum(nil))
	return st, nil
}

func index(dir string) (map[string]stamp, error) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	result := make(map[string]stamp)
	var total int64
	for _, entry := range entries {
		fd, ok := descriptor(entry.Name())
		if !ok && entry.Name() != "CURRENT" {
			continue
		}
		var st stamp
		if ok && fd.Type == storage.TypeTable {
			info, err := entry.Info()
			if err != nil {
				return nil, err
			}
			st = stamp{Size: info.Size(), Modified: info.ModTime().UnixNano()}
		} else {
			st, err = mutableStamp(filepath.Join(dir, entry.Name()), maxStoreBytes-total)
			if err != nil {
				return nil, err
			}
		}
		total += st.Size
		if total > maxStoreBytes {
			return nil, errors.New("Studio settings exceed reader capacity")
		}
		result[entry.Name()] = st
	}
	return result, nil
}

var errChanged = errors.New("Studio settings changed during read")

func snapshot(dir string) (storage.Storage, error) {
	before, err := index(dir)
	if err != nil {
		return nil, err
	}
	current, err := os.ReadFile(filepath.Join(dir, "CURRENT"))
	if err != nil {
		return nil, err
	}
	manifest, ok := descriptor(strings.TrimSpace(string(current)))
	if !ok || manifest.Type != storage.TypeManifest {
		return nil, errors.New("invalid LevelDB manifest")
	}
	mem := storage.NewMemStorage()
	var total int64
	for name, stat := range before {
		fd, ok := descriptor(name)
		if !ok {
			continue
		}
		total += stat.Size
		if total > maxStoreBytes {
			return nil, errors.New("Studio settings exceed reader capacity")
		}
		file, err := os.Open(filepath.Join(dir, name))
		if err != nil {
			return nil, err
		}
		dest, err := mem.Create(fd)
		if err != nil {
			file.Close()
			return nil, err
		}
		_, err = io.CopyN(dest, file, stat.Size)
		file.Close()
		closeErr := dest.Close()
		if err != nil {
			return nil, err
		}
		if closeErr != nil {
			return nil, closeErr
		}
	}
	after, err := index(dir)
	if err != nil {
		return nil, err
	}
	if !reflect.DeepEqual(before, after) {
		return nil, errChanged
	}
	return mem, mem.SetMeta(manifest)
}
func domString(b []byte) (string, bool) {
	if len(b) == 0 {
		return "", false
	}
	switch b[0] {
	case 1:
		return string(b[1:]), true
	case 0:
		if len(b)%2 != 1 {
			return "", false
		}
		words := make([]uint16, len(b)/2)
		for i := range words {
			words[i] = uint16(b[1+i*2]) | uint16(b[2+i*2])<<8
		}
		return string(utf16.Decode(words)), true
	}
	return "", false
}

var viewKey = regexp.MustCompile("^dmix_vg(?:Global|\\.[0-5])?$")
var addr = regexp.MustCompile("^(?:m|[a-z]+\\.[0-9]+)$")

func readViews(dir string) (map[string]map[string]any, error) {
	mem, err := snapshot(dir)
	if err != nil {
		return nil, err
	}
	defer mem.Close()
	db, err := leveldb.Open(mem, &opt.Options{ReadOnly: true, Strict: opt.StrictAll})
	if err != nil {
		return nil, err
	}
	defer db.Close()
	groups := map[string]map[string]any{}
	it := db.NewIterator(util.BytesPrefix([]byte("_")), nil)
	defer it.Release()
	for it.Next() {
		origin, key, ok := bytes.Cut(it.Key()[1:], []byte{0})
		if !ok {
			continue
		}
		name, ok := domString(key)
		if !ok || !viewKey.MatchString(name) {
			continue
		}
		val, ok := domString(it.Value())
		if !ok {
			return nil, errors.New("unrecognized Studio preference encoding")
		}
		group := groups[string(origin)]
		if group == nil {
			group = map[string]any{}
			groups[string(origin)] = group
		}
		if strings.HasPrefix(name, "dmix_vg.") {
			var members []string
			var packed string
			if json.Unmarshal([]byte(val), &packed) == nil {
				val = packed
			}
			if val != "" {
				if err := json.Unmarshal([]byte(val), &members); err != nil {
					return nil, fmt.Errorf("invalid membership for %s", name)
				}
			}
			if len(members) > 512 {
				return nil, errors.New("unexpected View length")
			}
			for _, id := range members {
				if !addr.MatchString(id) {
					return nil, fmt.Errorf("invalid strip ID in %s", name)
				}
			}
			group[name] = members
		} else {
			var n json.Number
			if err := json.Unmarshal([]byte(val), &n); err != nil {
				return nil, fmt.Errorf("invalid %s", name)
			}
			value, err := n.Int64()
			if err != nil {
				return nil, err
			}
			group[name] = value
		}
	}
	return groups, it.Error()
}
func main() {
	if len(os.Args) == 4 && os.Args[1] == "--follow" {
		if err := follow(os.Args[2], os.Args[3]); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "Specify the dMix Studio Local Storage directory.")
		os.Exit(2)
	}
	var records map[string]map[string]any
	var err error
	for attempt := 0; attempt < 12; attempt++ {
		records, err = readViews(os.Args[1])
		if !errors.Is(err, errChanged) {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if err = json.NewEncoder(os.Stdout).Encode(records); err != nil {
		os.Exit(1)
	}
}
