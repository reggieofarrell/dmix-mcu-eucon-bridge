package main

import (
	"bufio"
	"fmt"
	"io"
	"testing"

	"github.com/syndtr/goleveldb/leveldb"
)

func TestEditWhileViewStaysSelected(t *testing.T) {
	dir := t.TempDir()
	db, err := leveldb.OpenFile(dir, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	put := func(key, value string) {
		t.Helper()
		if err := db.Put([]byte("_http://127.0.0.1:64170/^0http://wails.localhost\x00\x01"+key), append([]byte{1}, value...), nil); err != nil {
			t.Fatal(err)
		}
	}
	put("dmix_vg", "0")
	requests, send := io.Pipe()
	replies, output := io.Pipe()
	defer replies.Close()
	defer send.Close()
	go func() {
		err := followViews(requests, output, dir, func() int { return 64170 })
		output.CloseWithError(err)
		requests.Close()
	}()
	scanner := bufio.NewScanner(replies)
	for _, edit := range []struct{ stored, want string }{
		{`["i.0","r.0"]`, "i.0,r.0"},
		{`["i.0","i.1"]`, "i.0,i.1"},
		{`["i.1"]`, "i.1"},
		{`[]`, "hold"},
		{`["i.2","i.0"]`, "i.2,i.0"},
	} {
		put("dmix_vg.0", edit.stored)
		if _, err := fmt.Fprintln(send, "0"); err != nil {
			t.Fatal(err)
		}
		if !scanner.Scan() || scanner.Text() != edit.want {
			t.Fatalf("layout %s yielded %q, error %v", edit.stored, scanner.Text(), scanner.Err())
		}
	}
}
