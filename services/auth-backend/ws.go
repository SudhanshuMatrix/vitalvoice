package main

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true // Allow all origins for dev/hackathon
	},
}

// Hub maintains the set of active WebSocket clients for dashboard events
type DashboardHub struct {
	mu          sync.Mutex
	subscribers map[string]map[*websocket.Conn]bool // history_id -> conns
}

var Hub = &DashboardHub{
	subscribers: make(map[string]map[*websocket.Conn]bool),
}

func (h *DashboardHub) Subscribe(historyID string, conn *websocket.Conn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if _, ok := h.subscribers[historyID]; !ok {
		h.subscribers[historyID] = make(map[*websocket.Conn]bool)
	}
	h.subscribers[historyID][conn] = true
	log.Printf("[WS HUB] New subscriber for history: %s", historyID)
}

func (h *DashboardHub) Unsubscribe(historyID string, conn *websocket.Conn) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if conns, ok := h.subscribers[historyID]; ok {
		delete(conns, conn)
		if len(conns) == 0 {
			delete(h.subscribers, historyID)
		}
	}
	log.Printf("[WS HUB] Subscriber left for history: %s", historyID)
}

func (h *DashboardHub) Broadcast(historyID string, event interface{}) {
	h.mu.Lock()
	defer h.mu.Unlock()
	conns, ok := h.subscribers[historyID]
	if !ok {
		return
	}

	payload, err := json.Marshal(event)
	if err != nil {
		log.Printf("[WS HUB] Broadcast marshal failed: %v", err)
		return
	}

	for conn := range conns {
		go func(c *websocket.Conn) {
			err := c.WriteMessage(websocket.TextMessage, payload)
			if err != nil {
				log.Printf("[WS HUB] Write error: %v", err)
				c.Close()
				h.Unsubscribe(historyID, c)
			}
		}(conn)
	}
}

func ServeDashboardWS(w http.ResponseWriter, r *http.Request) {
	historyID := r.URL.Path[len("/ws/dashboard/"):]
	if historyID == "" {
		http.Error(w, "missing history id", http.StatusBadRequest)
		return
	}

	// Upgrade connection
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("WS upgrade failed: %v", err)
		return
	}
	defer conn.Close()

	Hub.Subscribe(historyID, conn)
	defer Hub.Unsubscribe(historyID, conn)

	// Keep connection alive / drain incoming messages
	for {
		_, _, err := conn.ReadMessage()
		if err != nil {
			break
		}
	}
}

// 1:1 WebRTC Signaling Relay
type PeerConn struct {
	mu    sync.Mutex
	peers map[string]*websocket.Conn // role -> conn
}

type SignalRoomManager struct {
	mu    sync.Mutex
	rooms map[string]*PeerConn
}

var SignalRooms = &SignalRoomManager{
	rooms: make(map[string]*PeerConn),
}

func (m *SignalRoomManager) GetOrCreateRoom(roomID string) *PeerConn {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.rooms[roomID]; !ok {
		m.rooms[roomID] = &PeerConn{
			peers: make(map[string]*websocket.Conn),
		}
	}
	return m.rooms[roomID]
}

func (m *SignalRoomManager) RemovePeer(roomID string, role string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if room, ok := m.rooms[roomID]; ok {
		room.mu.Lock()
		delete(room.peers, role)
		empty := len(room.peers) == 0
		room.mu.Unlock()

		if empty {
			delete(m.rooms, roomID)
		}
	}
}

func ServeSignalWS(w http.ResponseWriter, r *http.Request) {
	// Expected route format: /ws/signal/{role}/{room_id}
	// We parse it manually from the path
	path := r.URL.Path
	// Simple path split
	var role, roomID string
	// /ws/signal/patient/1234 -> ["", "ws", "signal", "patient", "1234"]
	parts := splitPath(path)
	if len(parts) < 5 {
		http.Error(w, "invalid signaling path", http.StatusBadRequest)
		return
	}
	role = parts[3]
	roomID = parts[4]

	if role != "patient" && role != "clinician" {
		http.Error(w, "invalid role: "+role, http.StatusBadRequest)
		return
	}

	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("Signaling WS upgrade failed: %v", err)
		return
	}
	defer conn.Close()

	room := SignalRooms.GetOrCreateRoom(roomID)
	room.mu.Lock()
	// Kick existing peer with same role
	if existing, ok := room.peers[role]; ok {
		existing.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(4000, "replaced"), time.Now().Add(time.Second))
		existing.Close()
	}
	room.peers[role] = conn
	room.mu.Unlock()

	defer SignalRooms.RemovePeer(roomID, role)

	// Send initial "ready" state to client
	otherRole := "clinician"
	if role == "clinician" {
		otherRole = "patient"
	}

	room.mu.Lock()
	otherConn, hasOther := room.peers[otherRole]
	room.mu.Unlock()

	var otherVal interface{} = nil
	if hasOther {
		otherVal = otherRole
	}
	initialMsg, _ := json.Marshal(map[string]interface{}{
		"type": "ready",
		"peer": otherVal,
	})
	_ = conn.WriteMessage(websocket.TextMessage, initialMsg)

	// Inform other peer that we joined
	if hasOther {
		joinMsg, _ := json.Marshal(map[string]string{
			"type": "peer-joined",
		})
		_ = otherConn.WriteMessage(websocket.TextMessage, joinMsg)
		// Send peer-joined to ourselves as well
		_ = conn.WriteMessage(websocket.TextMessage, joinMsg)
	}

	for {
		_, msg, err := conn.ReadMessage()
		if err != nil {
			break
		}

		// Relay signal to the other peer
		room.mu.Lock()
		targetConn, ok := room.peers[otherRole]
		room.mu.Unlock()

		if ok {
			_ = targetConn.WriteMessage(websocket.TextMessage, msg)
		}
	}

	// Notify other peer of disconnect
	room.mu.Lock()
	targetConn, ok := room.peers[otherRole]
	room.mu.Unlock()
	if ok {
		leaveMsg, _ := json.Marshal(map[string]string{
			"type": "peer-left",
		})
		_ = targetConn.WriteMessage(websocket.TextMessage, leaveMsg)
	}
}

func splitPath(p string) []string {
	var parts []string
	var current string
	for i := 0; i < len(p); i++ {
		if p[i] == '/' {
			parts = append(parts, current)
			current = ""
		} else {
			current += string(p[i])
		}
	}
	parts = append(parts, current)
	return parts
}
