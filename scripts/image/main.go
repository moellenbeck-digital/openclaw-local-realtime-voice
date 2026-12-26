// The same unprivileged container delivers the release and relays local UI traffic.
package main

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"os"
	"time"
)

func fail(err error) {
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func forward(client net.Conn) {
	defer client.Close()
	server, err := net.DialTimeout("tcp", "gateway:18894", 5*time.Second)
	if err != nil {
		return
	}
	defer server.Close()
	go func() {
		io.Copy(server, client)
		server.(*net.TCPConn).CloseWrite()
	}()
	io.Copy(client, server)
}

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "Use lab, plugin, relay or check")
		os.Exit(2)
	}
	switch os.Args[1] {
	case "lab", "plugin":
		filename := "/openclaw-voice-lab.tar.gz"
		if os.Args[1] == "plugin" {
			filename = "/plugin.tgz"
		}
		f, err := os.Open(filename)
		fail(err)
		defer f.Close()
		_, err = io.Copy(os.Stdout, f)
		fail(err)
	case "relay":
		listener, err := net.Listen("tcp4", "0.0.0.0:18894")
		fail(err)
		for {
			c, err := listener.Accept()
			fail(err)
			go forward(c)
		}
	case "check":
		c, err := net.DialTimeout("tcp", "127.0.0.1:18894", 2*time.Second)
		fail(err)
		defer c.Close()
		fail(c.SetDeadline(time.Now().Add(3 * time.Second)))
		_, err = io.WriteString(c, "GET /readyz HTTP/1.1\r\nHost: 127.0.0.1:18894\r\nConnection: close\r\n\r\n")
		fail(err)
		var proto string
		var code int
		_, err = fmt.Fscan(bufio.NewReader(c), &proto, &code)
		fail(err)
		if code != 200 {
			os.Exit(1)
		}
	default:
		fmt.Fprintln(os.Stderr, "Use lab, plugin, relay or check")
		os.Exit(2)
	}
}
