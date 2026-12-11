//go:build !windows

package main

import "errors"

func follow(pidText, host string) error {
	return errors.New("Studio preference following requires Windows")
}
