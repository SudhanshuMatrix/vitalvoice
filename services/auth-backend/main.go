package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"runtime"
	"strings"
	"time"
)

func main() {
	loadDotEnv()

	cleanDBFlag := flag.Bool("clean-db", false, "Clean all database data and exit")
	flag.Parse()

	if *cleanDBFlag {
		log.Println("Database cleaning triggered...")
		if err := InitDB(); err != nil {
			log.Fatalf("Fatal DB init error: %v", err)
		}
		if err := CleanDBData(); err != nil {
			log.Fatalf("Failed to clean database: %v", err)
		}
		log.Println("Database data cleaned successfully (table structures preserved).")
		return
	}

	log.Println("Starting VitalVoice Go Backend...")

	// Establish Database connection & run migrations
	if err := InitDB(); err != nil {
		log.Fatalf("Fatal error: %v", err)
	}

	// Routers
	mux := http.NewServeMux()

	// Auth and profiles
	mux.HandleFunc("/auth/signup", DoctorSignup)
	mux.HandleFunc("/auth/login", DoctorLogin)
	mux.HandleFunc("/doctors/profile", func(w http.ResponseWriter, r *http.Request) {
		AuthMiddleware(http.HandlerFunc(GetDoctorProfile)).ServeHTTP(w, r)
	})
	mux.HandleFunc("/doctors/patients", func(w http.ResponseWriter, r *http.Request) {
		AuthMiddleware(http.HandlerFunc(ListDoctorPatients)).ServeHTTP(w, r)
	})

	// Pre-screening links
	mux.HandleFunc("/doctors/links", func(w http.ResponseWriter, r *http.Request) {
		AuthMiddleware(http.HandlerFunc(GenerateLink)).ServeHTTP(w, r)
	})
	mux.HandleFunc("/api/pre-screening/", ResolveLink)

	// History and Aadhaar
	mux.HandleFunc("/api/histories", CreateHistory)
	mux.HandleFunc("/api/histories/", func(w http.ResponseWriter, r *http.Request) {
		// Differentiate GET (retrieve full record) vs POST (timeline events/messages/reports)
		parts := splitPath(r.URL.Path)
		if len(parts) < 4 {
			http.Error(w, "invalid path", http.StatusBadRequest)
			return
		}
		// Route layout: /api/histories/{id}/events or /api/histories/{id}/messages etc
		id := parts[3]
		if len(parts) == 4 {
			// GET /api/histories/{id} or PUT/POST to update history
			if r.Method == http.MethodGet {
				rWithAuth := tryParseAuth(r)
				GetHistory(w, rWithAuth)
			} else if r.Method == http.MethodPut || r.Method == http.MethodPost {
				rWithAuth := tryParseAuth(r)
				UpdateHistory(w, rWithAuth)
			} else if r.Method == http.MethodDelete {
				rWithAuth := tryParseAuth(r)
				DeleteHistory(w, rWithAuth)
			} else {
				http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			}
			return
		}

		subRoute := parts[4]
		switch subRoute {
		case "events":
			if r.Method == http.MethodPost {
				HandleCreateEvent(w, r, id)
			} else {
				http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			}
		case "messages":
			if r.Method == http.MethodPost {
				HandleCreateMessage(w, r, id)
			} else {
				http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			}
		case "report":
			if r.Method == http.MethodPost {
				HandleSaveReport(w, r, id)
			} else {
				http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			}
		case "assistant":
			if r.Method == http.MethodPost {
				rWithAuth := tryParseAuth(r)
				HandleAssistantQuery(w, rWithAuth, id)
			} else {
				http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			}
		case "ambulance":
			if r.Method == http.MethodPost {
				HandleCallAmbulance(w, r, id)
			} else {
				http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			}
		default:
			http.Error(w, "unknown subroute", http.StatusNotFound)
		}
	})

	mux.HandleFunc("/api/doctors/ambulance-alerts", func(w http.ResponseWriter, r *http.Request) {
		AuthMiddleware(http.HandlerFunc(ListAmbulanceAlerts)).ServeHTTP(w, r)
	})

	mux.HandleFunc("/api/auth/aadhaar-login", AadhaarLogin)

	// Consultation Demo Analysis
	consultationHandler := func(w http.ResponseWriter, r *http.Request) {
		if strings.HasSuffix(r.URL.Path, "/demo-analysis") {
			GenerateDemoAnalysis(w, r)
		} else if strings.HasSuffix(r.URL.Path, "/analysis") {
			GetConsultationAnalysis(w, r)
		} else {
			if r.Method == http.MethodPost {
				GenerateDemoAnalysis(w, r)
			} else {
				GetConsultationAnalysis(w, r)
			}
		}
	}
	mux.HandleFunc("/api/consultations/", consultationHandler)
	mux.HandleFunc("/consultations/", consultationHandler)

	// Access requests
	mux.HandleFunc("/api/access-requests", func(w http.ResponseWriter, r *http.Request) {
		AuthMiddleware(http.HandlerFunc(RequestAccess)).ServeHTTP(w, r)
	})
	mux.HandleFunc("/api/access-requests/", func(w http.ResponseWriter, r *http.Request) {
		parts := splitPath(r.URL.Path)
		if len(parts) < 5 {
			http.Error(w, "invalid path", http.StatusBadRequest)
			return
		}
		action := parts[len(parts)-1]
		if action == "accept" {
			AcceptAccess(w, r)
		} else if action == "decline" {
			DeclineAccess(w, r)
		} else {
			http.Error(w, "unknown action", http.StatusNotFound)
		}
	})

	// Prescriptions
	mux.HandleFunc("/api/prescriptions", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			AuthMiddleware(http.HandlerFunc(CreatePrescription)).ServeHTTP(w, r)
		} else {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/prescriptions/", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPut {
			AuthMiddleware(http.HandlerFunc(UpdatePrescription)).ServeHTTP(w, r)
		} else {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/medicines/search", SearchMedicines)

	// Pharmacy portal auth
	mux.HandleFunc("/auth/pharmacy/signup", PharmacySignup)
	mux.HandleFunc("/auth/pharmacy/login", PharmacyLogin)
	mux.HandleFunc("/api/pharmacy/profile", func(w http.ResponseWriter, r *http.Request) {
		AuthMiddleware(http.HandlerFunc(GetPharmacyProfile)).ServeHTTP(w, r)
	})

	// Patient prescriptions for delivery popup pre-fill
	mux.HandleFunc("/api/patient/prescriptions", GetPatientPrescriptions)

	// Medicine delivery orders
	mux.HandleFunc("/api/medicine-orders", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			CreateMedicineOrder(w, r)
		} else if r.Method == http.MethodGet {
			rWithAuth := tryParseAuth(r)
			ListMedicineOrders(w, rWithAuth)
		} else {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		}
	})
	mux.HandleFunc("/api/medicine-orders/", func(w http.ResponseWriter, r *http.Request) {
		rWithAuth := tryParseAuth(r)
		HandleMedicineOrdersSubroutes(w, rWithAuth)
	})


	mux.HandleFunc("/api/attachments/upload", UploadAttachment)
	mux.HandleFunc("/api/attachments/", func(w http.ResponseWriter, r *http.Request) {
		rWithAuth := tryParseAuth(r)
		GetAttachmentFile(w, rWithAuth)
	})

	// WebSocket routes
	mux.HandleFunc("/ws/dashboard/", ServeDashboardWS)
	mux.HandleFunc("/ws/signal/", ServeSignalWS)
	mux.HandleFunc("/ws/audio/", ServeAudioWS)

	// Health check
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]bool{"ok": true})
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "5000"
	}

	// Expose standard CORS wrapper with panic recovery
	handler := recoveryHandler(LoggingMiddleware(corsHandler(mux)))

	log.Printf("Server listening on port %s...", port)
	if err := http.ListenAndServe(":"+port, handler); err != nil {
		log.Fatalf("Server stopped: %v", err)
	}
}

// corsHandler sets CORS headers for preflight and standard requests
func corsHandler(h http.Handler) http.Handler {
	allowedOrigins := map[string]bool{
		"https://vitalvoice-ai.onrender.com":   true,
		"https://vitalvoice-utbp.onrender.com": true,
		"http://localhost:3000":               true,
		"http://127.0.0.1:3000":               true,
		"http://localhost:8000":               true,
		"http://127.0.0.1:8000":               true,
		"http://localhost:5000":               true,
		"http://127.0.0.1:5000":               true,
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			if allowedOrigins[origin] {
				w.Header().Set("Access-Control-Allow-Origin", origin)
			}
		}
		w.Header().Set("Access-Control-Allow-Methods", "POST, GET, OPTIONS, PUT, DELETE")
		w.Header().Set("Access-Control-Allow-Headers", "Accept, Content-Type, Content-Length, Accept-Encoding, X-CSRF-Token, Authorization, X-Patient-Token")
		w.Header().Set("Access-Control-Allow-Credentials", "true")

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}

		h.ServeHTTP(w, r)
	})
}

// recoveryHandler recovers from panics and returns appropriate error responses
// In dev mode: returns full panic details with stack trace
// In production: returns a safe generic error message
func recoveryHandler(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		env := os.Getenv("ENV")
		if env == "" {
			env = "dev"
		}

		defer func() {
			if err := recover(); err != nil {
				// Get stack trace
				var stackTrace string
				if env == "dev" {
					buf := make([]byte, 4096)
					n := runtime.Stack(buf, false)
					stackTrace = string(buf[:n])
				}

				log.Printf("PANIC RECOVERED: %v\n%s", err, stackTrace)

				w.Header().Set("Content-Type", "application/json")
				if env == "dev" {
					w.WriteHeader(http.StatusInternalServerError)
					json.NewEncoder(w).Encode(map[string]interface{}{
						"error":     "panic",
						"detail":    fmt.Sprintf("%v", err),
						"traceback": stackTrace,
					})
				} else {
					w.WriteHeader(http.StatusInternalServerError)
					json.NewEncoder(w).Encode(map[string]string{
						"error":  "Internal Server Error",
						"detail": "An unexpected error occurred. Please try again.",
					})
				}
			}
		}()

		next.ServeHTTP(w, r)
	})
}

// tryParseAuth helper parses JWT if present in header or query parameter, without failing
func tryParseAuth(r *http.Request) *http.Request {
	var tokenStr string
	authHeader := r.Header.Get("Authorization")
	if authHeader != "" {
		parts := strings.Split(authHeader, " ")
		if len(parts) == 2 && strings.ToLower(parts[0]) == "bearer" {
			tokenStr = parts[1]
		}
	}
	if tokenStr == "" {
		tokenStr = r.URL.Query().Get("token")
	}
	if tokenStr == "" {
		return r
	}
	claims, err := ValidateToken(tokenStr)
	if err != nil {
		return r
	}
	ctx := context.WithValue(r.Context(), userContextKey, claims)
	return r.WithContext(ctx)
}

// Handle timeline event creation (posted from Python AI service)
type CreateEventReq struct {
	Transcript   string    `json:"transcript"`
	Symptom      string    `json:"symptom"`
	Severity     int       `json:"severity"`
	Temperature  *float64  `json:"temperature"`
	Arousal      float64   `json:"arousal"`
	Valence      float64   `json:"valence"`
	Dominance    float64   `json:"dominance"`
	Energy       float64   `json:"energy"`
	SpeakingRate float64   `json:"speaking_rate"`
	Pitch        float64   `json:"pitch"`
	PauseRatio   float64   `json:"pause_ratio"`
	Vector       []float64 `json:"vector"`
}

func formatVector(v []float64) string {
	var strs []string
	for _, val := range v {
		strs = append(strs, fmt.Sprintf("%g", val))
	}
	return "[" + strings.Join(strs, ",") + "]"
}

func HandleCreateEvent(w http.ResponseWriter, r *http.Request, historyID string) {
	var req CreateEventReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	tx, err := DB.Begin()
	if err != nil {
		http.Error(w, "transaction start failed", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	var eventID string
	var tempVal interface{} = nil
	if req.Temperature != nil {
		tempVal = *req.Temperature
	}
	var sevVal interface{} = nil
	if req.Severity > 0 {
		sevVal = req.Severity
	}
	var symVal interface{} = nil
	if req.Symptom != "" {
		symVal = req.Symptom
	}

	err = tx.QueryRow(`
		INSERT INTO timeline_events (health_history_id, transcript, symptom, severity, temperature)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id`, historyID, req.Transcript, symVal, sevVal, tempVal).Scan(&eventID)
	if err != nil {
		http.Error(w, "failed to insert timeline event: "+err.Error(), http.StatusInternalServerError)
		return
	}

	_, err = tx.Exec(`
		INSERT INTO voice_analysis (timeline_event_id, arousal, valence, dominance, energy, speaking_rate, pitch, pause_ratio)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		eventID, req.Arousal, req.Valence, req.Dominance, req.Energy, req.SpeakingRate, req.Pitch, req.PauseRatio)
	if err != nil {
		http.Error(w, "failed to insert voice analysis: "+err.Error(), http.StatusInternalServerError)
		return
	}

	// Insert embedding vector if provided
	if len(req.Vector) > 0 {
		vectorStr := formatVector(req.Vector)
		_, err = tx.Exec(`
			INSERT INTO embeddings (health_history_id, source_type, source_id, vector)
			VALUES ($1, 'timeline_event', $2, $3)`,
			historyID, eventID, vectorStr)
		if err != nil {
			log.Printf("Warning: Failed to save embedding vector: %v", err)
		}
	}

	// Update history last update
	_, _ = tx.Exec("UPDATE histories SET last_update = NOW() WHERE id = $1", historyID)

	if err := tx.Commit(); err != nil {
		http.Error(w, "transaction commit failed", http.StatusInternalServerError)
		return
	}

	// Broadcast event via WebSocket Hub
	eventPayload := map[string]interface{}{
		"type":       "timeline_event",
		"id":         eventID,
		"timestamp":  time.Now(),
		"transcript": req.Transcript,
		"symptom":    req.Symptom,
		"severity":   req.Severity,
		"voice_signal": map[string]float64{
			"arousal":       req.Arousal,
			"valence":       req.Valence,
			"dominance":     req.Dominance,
			"energy":        req.Energy,
			"speaking_rate": req.SpeakingRate,
			"pitch":         req.Pitch,
			"pause_ratio":   req.PauseRatio,
		},
	}
	Hub.Broadcast(historyID, eventPayload)

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{"id": eventID})
}

// Handle message creation
type CreateMessageReq struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

func HandleCreateMessage(w http.ResponseWriter, r *http.Request, historyID string) {
	var req CreateMessageReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	_, err := DB.Exec(`
		INSERT INTO conversation_messages (health_history_id, role, content)
		VALUES ($1, $2, $3)`, historyID, req.Role, req.Content)
	if err != nil {
		http.Error(w, "failed to save message: "+err.Error(), http.StatusInternalServerError)
		return
	}

	// Broadcast
	Hub.Broadcast(historyID, map[string]interface{}{
		"type":    "conversation_message",
		"role":    req.Role,
		"content": req.Content,
	})

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}

// Handle clinical report save
type SaveReportReq struct {
	Content string `json:"content"`
}

func HandleSaveReport(w http.ResponseWriter, r *http.Request, historyID string) {
	var req SaveReportReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	_, err := DB.Exec(`
		INSERT INTO reports (health_history_id, content)
		VALUES ($1, $2)
		ON CONFLICT (health_history_id) DO UPDATE SET content = $2`, historyID, req.Content)
	// Note: We need a unique constraint on health_history_id to do ON CONFLICT.
	// But let's check if the table creation query has one.
	// Ah, the CREATE TABLE query for reports does not have a UNIQUE constraint on health_history_id.
	// So we will just do a simple delete-and-insert or update. Let's delete-then-insert to be safe!
	if err != nil {
		// Fallback delete + insert
		_, _ = DB.Exec("DELETE FROM reports WHERE health_history_id = $1", historyID)
		_, err = DB.Exec(`
			INSERT INTO reports (health_history_id, content)
			VALUES ($1, $2)`, historyID, req.Content)
	}

	if err != nil {
		http.Error(w, "failed to save report: "+err.Error(), http.StatusInternalServerError)
		return
	}

	// Broadcast
	Hub.Broadcast(historyID, map[string]interface{}{
		"type":    "report_updated",
		"content": req.Content,
	})

	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}

// LoggingMiddleware logs detailed request/response information in dev mode
func LoggingMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		env := os.Getenv("ENV")
		if env == "" {
			env = "dev" // Default to dev environment
		}

		if env == "dev" {
			start := time.Now()

			// Read request body to log
			var bodyBytes []byte
			if r.Body != nil {
				var err error
				bodyBytes, err = io.ReadAll(r.Body)
				if err == nil {
					// Restore request body for subsequent handlers
					r.Body = io.NopCloser(bytes.NewBuffer(bodyBytes))
				}
			}

			log.Printf("[DEV LOG] HTTP REQUEST: %s %s from %s", r.Method, r.URL.Path, r.RemoteAddr)
			log.Printf("[DEV LOG] HEADERS: %v", r.Header)
			if len(bodyBytes) > 0 {
				log.Printf("[DEV LOG] BODY: %s", string(bodyBytes))
			}

			// Wrap response writer to capture status code
			wrapped := &responseWriterWrapper{ResponseWriter: w, status: http.StatusOK}
			next.ServeHTTP(wrapped, r)

			log.Printf("[DEV LOG] HTTP RESPONSE: Status %d | Duration %s", wrapped.status, time.Since(start))
		} else {
			next.ServeHTTP(w, r)
		}
	})
}

type responseWriterWrapper struct {
	http.ResponseWriter
	status int
}

func (rw *responseWriterWrapper) WriteHeader(code int) {
	rw.status = code
	rw.ResponseWriter.WriteHeader(code)
}

func (rw *responseWriterWrapper) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	hj, ok := rw.ResponseWriter.(http.Hijacker)
	if !ok {
		return nil, nil, fmt.Errorf("webserver doesn't support hijacking")
	}
	return hj.Hijack()
}

// loadDotEnv loads environment variables from a .env file if it exists
func loadDotEnv() {
	paths := []string{".env", "../.env", "../../.env"}
	for _, path := range paths {
		file, err := os.Open(path)
		if err != nil {
			continue
		}
		defer file.Close()

		log.Printf("[CONFIG] Loading environment variables from: %s", path)
		scanner := bufio.NewScanner(file)
		for scanner.Scan() {
			line := strings.TrimSpace(scanner.Text())
			if line == "" || strings.HasPrefix(line, "#") {
				continue
			}
			parts := strings.SplitN(line, "=", 2)
			if len(parts) == 2 {
				key := strings.TrimSpace(parts[0])
				val := strings.TrimSpace(parts[1])
				// Strip surrounding quotes
				if (strings.HasPrefix(val, "\"") && strings.HasSuffix(val, "\"")) ||
					(strings.HasPrefix(val, "'") && strings.HasSuffix(val, "'")) {
					val = val[1 : len(val)-1]
				}
				// Set env only if not already set in system environment
				if os.Getenv(key) == "" {
					os.Setenv(key, val)
				}
			}
		}
		break // Stop once we successfully load one of the files
	}
}
func splitPath(p string) []string {
	return strings.Split(p, "/")
}

func normalizeURL(urlStr string, defaultScheme string) string {
	urlStr = strings.TrimSpace(urlStr)
	if urlStr == "" {
		return ""
	}
	if !strings.HasPrefix(urlStr, "http://") && !strings.HasPrefix(urlStr, "https://") &&
		!strings.HasPrefix(urlStr, "ws://") && !strings.HasPrefix(urlStr, "wss://") {
		return defaultScheme + "://" + urlStr
	}
	return urlStr
}
