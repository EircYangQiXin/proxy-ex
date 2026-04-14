package main

import (
	"context"
	"fmt"
	"os"

	"proxy-ex/apps/companion/internal/api"
	"proxy-ex/apps/companion/internal/nativehost"
)

var version = "0.1.0-dev"

func main() {
	service := api.NewService(version)
	host := nativehost.NewHost(service, os.Stdin, os.Stdout)

	if err := host.Serve(context.Background()); err != nil {
		fmt.Fprintln(os.Stderr, err.Error())
		os.Exit(1)
	}
}
