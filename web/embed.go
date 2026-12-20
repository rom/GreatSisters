// Package web embeds the browser front-end (web/public).
//
// The front-end is plain ES modules, Canvas 2D and Web Audio: it needs no
// build step, so `go build` always produces a complete binary. Run the
// server with -static web/public to edit the front-end without rebuilding.
package web

import (
	"embed"
	"io/fs"
)

//go:embed all:public
var public embed.FS

// Dist returns the embedded front-end rooted at public/.
func Dist() (fs.FS, error) {
	return fs.Sub(public, "public")
}
