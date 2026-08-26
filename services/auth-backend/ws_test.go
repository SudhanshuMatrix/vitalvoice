package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gorilla/websocket"
)

func TestServeSignalWS(t *testing.T) {
	s := httptest.NewServer(http.HandlerFunc(ServeSignalWS))
	defer s.Close()

	// Convert http:// to ws://
	u := "ws" + strings.TrimPrefix(s.URL, "http") + "/ws/signal/patient/testroom"

	// Connect to the server
	ws, _, err := websocket.DefaultDialer.Dial(u, nil)
	if err != nil {
		t.Fatalf("Failed to connect: %v", err)
	}
	defer ws.Close()
}
