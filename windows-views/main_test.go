package main

import (
	"encoding/json"
	"github.com/syndtr/goleveldb/leveldb"
	"github.com/syndtr/goleveldb/leveldb/util"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"
)

func TestViewSettingsOnOpenProfile(t *testing.T) {
	dir := t.TempDir()
	db, err := leveldb.OpenFile(dir, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	key := func(name string) []byte { return []byte("_http://127.0.0.1:10080\x00\x01" + name) }
	put := func(name string, value any) {
		t.Helper()
		raw, err := json.Marshal(value)
		if err != nil {
			t.Fatal(err)
		}
		if err = db.Put(key(name), append([]byte{1}, raw...), nil); err != nil {
			t.Fatal(err)
		}
	}
	put("dmix_vg", 0)
	put("dmix_vg.0", `["i.5","i.2"]`)
	put("dmix_vg.1", `["i.4"]`)
	if err = db.CompactRange(util.Range{}); err != nil {
		t.Fatal(err)
	}
	put("dmix_vg.0", `["r.2","i.5","i.0"]`)
	if err = db.Delete(key("dmix_vg.1"), nil); err != nil {
		t.Fatal(err)
	}
	put("unrelated", "private")
	before, err := index(dir)
	if err != nil {
		t.Fatal(err)
	}
	groups, err := readViews(dir)
	if err != nil {
		t.Fatal(err)
	}
	after, err := index(dir)
	if err != nil || !reflect.DeepEqual(before, after) {
		t.Fatal("source changed", err)
	}
	got := groups["http://127.0.0.1:10080"]
	want := map[string]any{"dmix_vg": int64(0), "dmix_vg.0": []string{"r.2", "i.5", "i.0"}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %#v", got)
	}
}

func TestIndexDetectsInPlaceJournalEdits(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "000004.log")
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	fixed := time.Unix(1700000000, 0)
	write := func(s string) map[string]stamp {
		t.Helper()
		if _, err := f.WriteAt([]byte(s), 0); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(path, fixed, fixed); err != nil {
			t.Fatal(err)
		}
		result, err := index(dir)
		if err != nil {
			t.Fatal(err)
		}
		return result
	}
	a, b := write("old"), write("new")
	if reflect.DeepEqual(a, b) {
		t.Fatal("same-size journal edit was ignored")
	}
}
