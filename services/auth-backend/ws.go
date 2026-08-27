package main

import (
	"encoding/json"
	"log"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		// TODO: Restrict this in production.
		return true
	},
}

var uuidRegex = regexp.MustCompile(`^[a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12}$`)

func isValidUUID(uuid string) bool {
	return uuidRegex.MatchString(uuid)
}

func isDevMode() bool {
	mode := os.Getenv("MODE")
	if mode == "" {
		mode = os.Getenv("ENV")
	}
	return strings.ToLower(mode) == "dev"
}

func handleWSError(w http.ResponseWriter, r *http.Request, errMsg string, statusCode int) {
	log.Printf("[WS ERROR] Path: %s, Error: %s, Status: %d", r.URL.Path, errMsg, statusCode)
	if isDevMode() {
		// Upgrade connection to WebSocket so we can show the error in wss
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			log.Printf("[WS ERROR] Upgrade failed: %v", err)
			return
		}
		defer conn.Close()

		// Write the error as a JSON message
		errorMsg := map[string]interface{}{
			"error":  errMsg,
			"status": statusCode,
		}
		_ = conn.WriteJSON(errorMsg)
	} else {
		// Return appropriate HTTP status code
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(statusCode)
		detailMsg := errMsg
		if statusCode == http.StatusInternalServerError {
			detailMsg = "An unexpected error occurred. Please try again."
		}
		_ = json.NewEncoder(w).Encode(map[string]string{
			"error":  http.StatusText(statusCode),
			"detail": detailMsg,
		})
	}
}

// -----------------------------------------------------------------------------
// Dashboard WebSocket Hub
// -----------------------------------------------------------------------------

// DashboardClient wraps a websocket connection with a write mutex.
// Gorilla WebSocket allows one concurrent reader and one concurrent writer,
// but multiple concurrent writers are not safe.
type DashboardClient struct {
	conn    *websocket.Conn
	writeMu sync.Mutex
}

func (c *DashboardClient) WriteMessage(messageType int, data []byte) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()

	return c.conn.WriteMessage(messageType, data)
}

func (c *DashboardClient) Close() error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()

	return c.conn.Close()
}

// DashboardHub maintains active WebSocket clients by history ID.
type DashboardHub struct {
	mu          sync.RWMutex
	subscribers map[string]map[*DashboardClient]bool
}

var Hub = &DashboardHub{
	subscribers: make(map[string]map[*DashboardClient]bool),
}

func (h *DashboardHub) Subscribe(historyID string, client *DashboardClient) {
	h.mu.Lock()
	defer h.mu.Unlock()

	if _, ok := h.subscribers[historyID]; !ok {
		h.subscribers[historyID] = make(map[*DashboardClient]bool)
	}

	h.subscribers[historyID][client] = true

	log.Printf("[WS HUB] New subscriber for history: %s", historyID)
}

func (h *DashboardHub) Unsubscribe(historyID string, client *DashboardClient) {
	h.mu.Lock()
	defer h.mu.Unlock()

	if conns, ok := h.subscribers[historyID]; ok {
		delete(conns, client)

		if len(conns) == 0 {
			delete(h.subscribers, historyID)
		}
	}

	log.Printf("[WS HUB] Subscriber left for history: %s", historyID)
}

func (h *DashboardHub) Broadcast(historyID string, event interface{}) {
	payload, err := json.Marshal(event)
	if err != nil {
		log.Printf("[WS HUB] Broadcast marshal failed: %v", err)
		return
	}

	// Copy the clients while holding the lock.
	// Do NOT perform network I/O while holding h.mu.
	h.mu.RLock()

	conns := make([]*DashboardClient, 0)

	if subscribers, ok := h.subscribers[historyID]; ok {
		for client := range subscribers {
			conns = append(conns, client)
		}
	}

	h.mu.RUnlock()

	// Each client has its own write mutex.
	for _, client := range conns {
		go func(c *DashboardClient) {
			if err := c.WriteMessage(websocket.TextMessage, payload); err != nil {
				log.Printf("[WS HUB] Write error: %v", err)

				_ = c.Close()
				h.Unsubscribe(historyID, c)
			}
		}(client)
	}
}

func ServeDashboardWS(w http.ResponseWriter, r *http.Request) {
	const prefix = "/ws/dashboard/"

	if !strings.HasPrefix(r.URL.Path, prefix) {
		handleWSError(w, r, "invalid dashboard websocket path", http.StatusBadRequest)
		return
	}

	historyID := strings.TrimPrefix(r.URL.Path, prefix)

	if historyID == "" {
		handleWSError(w, r, "missing history id", http.StatusBadRequest)
		return
	}

	// Validate history ID exists in DB
	if DB != nil {
		if !isValidUUID(historyID) {
			handleWSError(w, r, "history not found", http.StatusNotFound)
			return
		}
		var exists bool
		err := DB.QueryRow("SELECT EXISTS(SELECT 1 FROM histories WHERE id = $1)", historyID).Scan(&exists)
		if err != nil {
			handleWSError(w, r, "database error: "+err.Error(), http.StatusInternalServerError)
			return
		}
		if !exists {
			handleWSError(w, r, "history not found", http.StatusNotFound)
			return
		}
	}

	// Upgrade connection.
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("[WS DASHBOARD] Upgrade failed: %v", err)
		return
	}

	client := &DashboardClient{
		conn: conn,
	}

	defer func() {
		_ = client.Close()
	}()

	Hub.Subscribe(historyID, client)
	defer Hub.Unsubscribe(historyID, client)

	// Keep connection alive / drain incoming messages.
	for {
		if _, _, err := conn.ReadMessage(); err != nil {
			break
		}
	}
}

// -----------------------------------------------------------------------------
// 1:1 WebRTC Signaling
// -----------------------------------------------------------------------------

// SignalPeer wraps a WebSocket connection with a write mutex.
type SignalPeer struct {
	conn    *websocket.Conn
	writeMu sync.Mutex
}

func (p *SignalPeer) WriteMessage(messageType int, data []byte) error {
	p.writeMu.Lock()
	defer p.writeMu.Unlock()

	return p.conn.WriteMessage(messageType, data)
}

func (p *SignalPeer) WriteJSON(v interface{}) error {
	p.writeMu.Lock()
	defer p.writeMu.Unlock()

	return p.conn.WriteJSON(v)
}

func (p *SignalPeer) WriteControl(
	messageType int,
	data []byte,
	deadline time.Time,
) error {
	p.writeMu.Lock()
	defer p.writeMu.Unlock()

	return p.conn.WriteControl(messageType, data, deadline)
}

func (p *SignalPeer) Close() error {
	p.writeMu.Lock()
	defer p.writeMu.Unlock()

	return p.conn.Close()
}

// PeerConn represents one signaling room.
type PeerConn struct {
	mu    sync.RWMutex
	peers map[string]*SignalPeer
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

	room, ok := m.rooms[roomID]
	if !ok {
		room = &PeerConn{
			peers: make(map[string]*SignalPeer),
		}

		m.rooms[roomID] = room
	}

	return room
}

// RemovePeer removes the peer only if it is still the same connection.
//
// This is important when a client reconnects with the same role.
// Otherwise the old connection's deferred cleanup could accidentally
// delete the newly connected peer.
func (m *SignalRoomManager) RemovePeer(
	roomID string,
	role string,
	peer *SignalPeer,
) {
	m.mu.Lock()
	defer m.mu.Unlock()

	room, ok := m.rooms[roomID]
	if !ok {
		return
	}

	room.mu.Lock()

	current, exists := room.peers[role]

	if exists && current == peer {
		delete(room.peers, role)
	}

	empty := len(room.peers) == 0

	room.mu.Unlock()

	if empty {
		delete(m.rooms, roomID)
	}
}

func ServeSignalWS(w http.ResponseWriter, r *http.Request) {
	// Expected:
	//
	// /ws/signal/{role}/{room_id}
	//
	// Example:
	// /ws/signal/patient/1234
	// /ws/signal/clinician/1234

	const prefix = "/ws/signal/"

	if !strings.HasPrefix(r.URL.Path, prefix) {
		handleWSError(w, r, "invalid signaling path", http.StatusBadRequest)
		return
	}

	path := strings.TrimPrefix(r.URL.Path, prefix)

	parts := strings.Split(path, "/")

	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		handleWSError(w, r, "invalid signaling path", http.StatusBadRequest)
		return
	}

	role := parts[0]
	roomID := parts[1]

	if role != "patient" && role != "clinician" {
		handleWSError(w, r, "invalid role: "+role, http.StatusBadRequest)
		return
	}

	// Validate room ID exists in DB
	if DB != nil {
		if !isValidUUID(roomID) {
			handleWSError(w, r, "room not found", http.StatusNotFound)
			return
		}
		var exists bool
		err := DB.QueryRow("SELECT EXISTS(SELECT 1 FROM histories WHERE id = $1)", roomID).Scan(&exists)
		if err != nil {
			handleWSError(w, r, "database error: "+err.Error(), http.StatusInternalServerError)
			return
		}
		if !exists {
			handleWSError(w, r, "room not found", http.StatusNotFound)
			return
		}
	}

	// Upgrade WebSocket.
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("[SIGNAL] WebSocket upgrade failed: %v", err)
		return
	}

	peer := &SignalPeer{
		conn: conn,
	}

	defer func() {
		_ = peer.Close()
	}()

	room := SignalRooms.GetOrCreateRoom(roomID)

	// -------------------------------------------------------------------------
	// Register peer.
	// -------------------------------------------------------------------------

	var existingPeer *SignalPeer

	room.mu.Lock()

	if existing, ok := room.peers[role]; ok {
		existingPeer = existing
	}

	room.peers[role] = peer

	room.mu.Unlock()

	// Kick the previous connection outside the room lock.
	if existingPeer != nil {
		closePayload := websocket.FormatCloseMessage(
			4000,
			"replaced",
		)

		_ = existingPeer.WriteControl(
			websocket.CloseMessage,
			closePayload,
			time.Now().Add(time.Second),
		)

		_ = existingPeer.Close()
	}

	// Make sure this particular connection does not remove a newer
	// connection using the same role.
	defer SignalRooms.RemovePeer(roomID, role, peer)

	// -------------------------------------------------------------------------
	// Find the other peer.
	// -------------------------------------------------------------------------

	otherRole := "clinician"

	if role == "clinician" {
		otherRole = "patient"
	}

	room.mu.RLock()
	otherPeer, hasOther := room.peers[otherRole]
	room.mu.RUnlock()

	// -------------------------------------------------------------------------
	// Send initial ready state.
	// -------------------------------------------------------------------------

	var otherVal interface{}

	if hasOther {
		otherVal = otherRole
	}

	initialMsg := map[string]interface{}{
		"type": "ready",
		"peer": otherVal,
	}

	if err := peer.WriteJSON(initialMsg); err != nil {
		log.Printf("[SIGNAL] Failed to send ready message: %v", err)
		return
	}

	// -------------------------------------------------------------------------
	// Notify both peers that another peer joined.
	// -------------------------------------------------------------------------

	if hasOther {
		joinMsg := map[string]string{
			"type": "peer-joined",
		}

		if err := otherPeer.WriteJSON(joinMsg); err != nil {
			log.Printf("[SIGNAL] Failed to notify other peer: %v", err)
		}

		if err := peer.WriteJSON(joinMsg); err != nil {
			log.Printf("[SIGNAL] Failed to notify new peer: %v", err)
			return
		}
	}

	// -------------------------------------------------------------------------
	// Relay signaling messages.
	// -------------------------------------------------------------------------

	for {
		_, msg, err := conn.ReadMessage()
		if err != nil {
			break
		}

		room.mu.RLock()
		targetPeer := room.peers[otherRole]
		room.mu.RUnlock()

		if targetPeer == nil {
			// Other peer isn't connected yet.
			continue
		}

		if err := targetPeer.WriteMessage(
			websocket.TextMessage,
			msg,
		); err != nil {
			log.Printf("[SIGNAL] Relay write failed: %v", err)
		}
	}

	// -------------------------------------------------------------------------
	// Notify other peer that this connection left.
	// -------------------------------------------------------------------------

	room.mu.RLock()

	targetPeer := room.peers[otherRole]

	room.mu.RUnlock()

	if targetPeer != nil {
		leaveMsg := map[string]string{
			"type": "peer-left",
		}

		if err := targetPeer.WriteJSON(leaveMsg); err != nil {
			log.Printf("[SIGNAL] Failed to send peer-left: %v", err)
		}
	}
}

func ServeAudioWS(w http.ResponseWriter, r *http.Request) {
	// Expected: /ws/audio/{role}/{room_id}
	const prefix = "/ws/audio/"
	if !strings.HasPrefix(r.URL.Path, prefix) {
		handleWSError(w, r, "invalid audio WS path", http.StatusBadRequest)
		return
	}

	path := strings.TrimPrefix(r.URL.Path, prefix)
	parts := strings.Split(path, "/")
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		handleWSError(w, r, "invalid audio WS path", http.StatusBadRequest)
		return
	}

	role := parts[0]
	roomID := parts[1]

	if role != "patient" && role != "clinician" {
		handleWSError(w, r, "invalid role: "+role, http.StatusBadRequest)
		return
	}

	// Validate room ID exists in DB
	if DB != nil {
		if !isValidUUID(roomID) {
			handleWSError(w, r, "room not found", http.StatusNotFound)
			return
		}
		var exists bool
		err := DB.QueryRow("SELECT EXISTS(SELECT 1 FROM histories WHERE id = $1)", roomID).Scan(&exists)
		if err != nil {
			handleWSError(w, r, "database error: "+err.Error(), http.StatusInternalServerError)
			return
		}
		if !exists {
			handleWSError(w, r, "room not found", http.StatusNotFound)
			return
		}
	}

	// Establish connection to client
	clientConn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Printf("[WS AUDIO PROXY] Upgrade client failed: %v", err)
		return
	}
	defer clientConn.Close()

	// Dial the Python AI service
	aiURL := os.Getenv("AI_SERVICE_URL")
	if aiURL == "" {
		aiURL = "http://localhost:8000"
	}
	// Convert http(s) to ws(s)
	targetWSURL := strings.Replace(aiURL, "http://", "ws://", 1)
	targetWSURL = strings.Replace(targetWSURL, "https://", "wss://", 1)
	targetWSURL = targetWSURL + r.URL.Path
	if r.URL.RawQuery != "" {
		targetWSURL += "?" + r.URL.RawQuery
	}

	log.Printf("[WS AUDIO PROXY] Dialing AI service: %s", targetWSURL)
	targetConn, _, err := websocket.DefaultDialer.Dial(targetWSURL, nil)
	if err != nil {
		log.Printf("[WS AUDIO PROXY] Dial AI service failed: %v", err)
		// Send error back to client
		_ = clientConn.WriteJSON(map[string]interface{}{
			"error":  "AI audio service unavailable: " + err.Error(),
			"status": http.StatusBadGateway,
		})
		return
	}
	defer targetConn.Close()

	// Forward messages bidirectionally
	errChan := make(chan error, 2)
	go func() {
		for {
			mt, message, err := clientConn.ReadMessage()
			if err != nil {
				errChan <- err
				return
			}
			err = targetConn.WriteMessage(mt, message)
			if err != nil {
				errChan <- err
				return
			}
		}
	}()

	go func() {
		for {
			mt, message, err := targetConn.ReadMessage()
			if err != nil {
				errChan <- err
				return
			}
			err = clientConn.WriteMessage(mt, message)
			if err != nil {
				errChan <- err
				return
			}
		}
	}()

	<-errChan
}
