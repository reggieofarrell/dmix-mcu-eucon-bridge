package main

import (
	"bufio"
	"encoding/binary"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"syscall"
	"unsafe"
)

var tcpTable = syscall.NewLazyDLL("iphlpapi.dll").NewProc("GetExtendedTcpTable")

// The local Studio proxy port changes on relaunch. Require its current connection
// to the specified desk and an established client on exactly one loopback listener.
func studioPort(rows []byte, pid uint32, desk net.IP) int {
	if len(rows) < 4 {
		return 0
	}
	n := int(binary.LittleEndian.Uint32(rows))
	if n > (len(rows)-4)/24 {
		return 0
	}
	listeners := map[int]bool{}
	active := map[int]bool{}
	connected := false
	for i := 0; i < n; i++ {
		r := rows[4+i*24:]
		if binary.LittleEndian.Uint32(r[20:]) != pid {
			continue
		}
		state := binary.LittleEndian.Uint32(r)
		port := int(binary.BigEndian.Uint16(r[8:]))
		if state == 5 && net.IP(r[12:16]).Equal(desk) && binary.BigEndian.Uint16(r[16:]) == 80 {
			connected = true
		}
		if !net.IP(r[4:8]).Equal(net.IPv4(127, 0, 0, 1)) {
			continue
		}
		if state == 2 {
			listeners[port] = true
		}
		if state == 5 && net.IP(r[12:16]).Equal(net.IPv4(127, 0, 0, 1)) {
			active[port] = true
		}
	}
	found := 0
	for p := range listeners {
		if active[p] {
			if found != 0 {
				return 0
			}
			found = p
		}
	}
	if !connected {
		return 0
	}
	return found
}
func proxyPort(pid uint32, desk net.IP) int {
	var size uint32
	tcpTable.Call(0, uintptr(unsafe.Pointer(&size)), 0, 2, 5, 0)
	if size < 4 || size > 16<<20 {
		return 0
	}
	data := make([]byte, size)
	ret, _, _ := tcpTable.Call(uintptr(unsafe.Pointer(&data[0])), uintptr(unsafe.Pointer(&size)), 0, 2, 5, 0)
	if ret != 0 {
		return 0
	}
	return studioPort(data, pid, desk)
}
func follow(pidText, host string) error {
	pid, err := strconv.ParseUint(pidText, 10, 32)
	if err != nil {
		return err
	}
	desk := net.ParseIP(host).To4()
	if desk == nil {
		return fmt.Errorf("invalid desk IPv4 address")
	}
	dir := filepath.Join(os.Getenv("APPDATA"), "dMix Studio.exe", "EBWebView", "Default", "Local Storage", "leveldb")
	return followViews(os.Stdin, os.Stdout, dir, func() int { return proxyPort(uint32(pid), desk) })
}

func followViews(in io.Reader, out io.Writer, dir string, currentPort func() int) error {
	var last map[string]stamp
	var records map[string]map[string]any
	scanner := bufio.NewScanner(in)
	for scanner.Scan() {
		idx, err := strconv.Atoi(scanner.Text())
		reply := "hold"
		if err == nil && idx >= 0 && idx <= 5 {
			port := currentPort()
			current, err := index(dir)
			if err != nil {
				last = nil
				records = nil
			} else if !reflect.DeepEqual(last, current) || records == nil {
				records, err = readViews(dir)
				if err == nil {
					last = current
				} else {
					last = nil
					records = nil
				}
			}
			origin := fmt.Sprintf("http://127.0.0.1:%d/^0http://wails.localhost", port)
			group := records[origin]
			ids, ok := group[fmt.Sprintf("dmix_vg.%d", idx)].([]string)
			global := group["dmix_vgGlobal"]
			if port != 0 && group["dmix_vg"] == int64(idx) && (global == nil || global == int64(0)) && ok && len(ids) > 0 {
				reply = strings.Join(ids, ",")
			}
		}
		if _, err := fmt.Fprintln(out, reply); err != nil {
			return err
		}
	}
	return scanner.Err()
}
