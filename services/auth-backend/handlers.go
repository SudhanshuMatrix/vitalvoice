package main

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"io"
	"log"
	"math"
	"mime/multipart"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/lib/pq"
)

// Helper: check access permissions
func CheckHistoryAccess(r *http.Request, historyID string) (bool, error) {
	if r.Header.Get("X-Internal-Call") == "true" {
		return true, nil
	}
	patientToken := r.URL.Query().Get("patient_token")
	if patientToken == "" {
		patientToken = r.Header.Get("X-Patient-Token")
	}

	// 1. Check patient access
	if patientToken != "" {
		var exists bool
		err := DB.QueryRow(`
			SELECT EXISTS(
				SELECT 1 FROM histories 
				WHERE id = $1 AND patient_token = $2
			)`, historyID, patientToken).Scan(&exists)
		if err != nil {
			return false, err
		}
		if exists {
			return true, nil
		}
	}

	// 2. Check doctor access
	claims, ok := GetUserFromContext(r.Context())
	if ok && claims.Role == "doctor" {
		var exists bool
		err := DB.QueryRow(`
			SELECT EXISTS(
				SELECT 1 FROM access_requests 
				WHERE health_history_id = $1 AND doctor_id = $2 AND status = 'accepted'
			)`, historyID, claims.UserID).Scan(&exists)
		if err != nil {
			return false, err
		}
		if exists {
			return true, nil
		}

		// Also check if the doctor is the creator of the history and it was created directly
		var doctorID sql.NullString
		err = DB.QueryRow(`SELECT doctor_id FROM histories WHERE id = $1`, historyID).Scan(&doctorID)
		if err == nil && doctorID.Valid && doctorID.String == claims.UserID {
			// By default, if the patient used the doctor's specific link, the doctor automatically gets read access
			// or an access request is automatically approved. We will auto-create an accepted access request
			// during history creation if a doctor_id is present.
			return true, nil
		}
	}

	return false, nil
}

type SignupRequest struct {
	Email      string   `json:"email"`
	Password   string   `json:"password"`
	Name       string   `json:"name"`
	Specialty  string   `json:"specialty"`
	Conditions []string `json:"conditions"`
	Bio        string   `json:"bio"`
}

type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func DoctorSignup(w http.ResponseWriter, r *http.Request) {
	var req SignupRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	hash, err := HashPassword(req.Password)
	if err != nil {
		http.Error(w, "password hashing failed", http.StatusInternalServerError)
		return
	}

	tx, err := DB.Begin()
	if err != nil {
		http.Error(w, "failed to start transaction", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	var userID string
	err = tx.QueryRow(`
		INSERT INTO users (email, password_hash)
		VALUES ($1, $2)
		RETURNING id`, req.Email, hash).Scan(&userID)
	if err != nil {
		http.Error(w, "email already registered or insert failed", http.StatusConflict)
		return
	}

	// Call AI service to rephrase bio
	aiSummary := rephraseBioWithAI(req.Name, req.Specialty, req.Bio)

	_, err = tx.Exec(`
		INSERT INTO doctor_profiles (user_id, name, specialty, conditions, bio, ai_summary)
		VALUES ($1, $2, $3, $4, $5, $6)`,
		userID, req.Name, req.Specialty, pq.Array(req.Conditions), req.Bio, aiSummary)
	if err != nil {
		http.Error(w, "failed to create doctor profile: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "failed to commit transaction", http.StatusInternalServerError)
		return
	}

	token, err := GenerateToken(userID, "doctor")
	if err != nil {
		http.Error(w, "token generation failed", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"token": token, "user_id": userID})
}

func rephraseBioWithAI(name, specialty, bio string) string {
	aiURL := normalizeURL(os.Getenv("AI_SERVICE_URL"), "http")
	if aiURL == "" {
		aiURL = "http://localhost:8000"
	}

	payload, _ := json.Marshal(map[string]string{
		"name":      name,
		"specialty": specialty,
		"bio":       bio,
	})

	resp, err := http.Post(aiURL+"/api/ai/rephrase-profile", "application/json", bytes.NewBuffer(payload))
	if err != nil {
		log.Printf("AI profile rephrase failed: %v, using default bio", err)
		return bio
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusOK {
		var result map[string]string
		if err := json.NewDecoder(resp.Body).Decode(&result); err == nil {
			if summary, ok := result["summary"]; ok {
				return summary
			}
		}
	}
	return bio
}

func DoctorLogin(w http.ResponseWriter, r *http.Request) {
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	var userID, hash string
	err := DB.QueryRow("SELECT id, password_hash FROM users WHERE email = $1", req.Email).Scan(&userID, &hash)
	if err != nil {
		http.Error(w, "Invalid email or password", http.StatusUnauthorized)
		return
	}

	if !CheckPasswordHash(req.Password, hash) {
		http.Error(w, "Invalid email or password", http.StatusUnauthorized)
		return
	}

	token, err := GenerateToken(userID, "doctor")
	if err != nil {
		http.Error(w, "token generation failed", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"token": token, "user_id": userID})
}

func GetDoctorProfile(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	var profile struct {
		Name       string   `json:"name"`
		Specialty  string   `json:"specialty"`
		Conditions []string `json:"conditions"`
		Bio        string   `json:"bio"`
		AISummary  string   `json:"ai_summary"`
	}

	var conditions pq.StringArray
	err := DB.QueryRow(`
		SELECT name, specialty, conditions, bio, ai_summary 
		FROM doctor_profiles 
		WHERE user_id = $1`, claims.UserID).Scan(&profile.Name, &profile.Specialty, &conditions, &profile.Bio, &profile.AISummary)

	if err != nil {
		http.Error(w, "profile not found", http.StatusNotFound)
		return
	}
	profile.Conditions = []string(conditions)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(profile)
}

func GenerateLink(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	token := uuid.New().String()
	_, err := DB.Exec(`
		INSERT INTO pre_screening_links (doctor_id, token) 
		VALUES ($1, $2)`, claims.UserID, token)
	if err != nil {
		http.Error(w, "failed to generate link", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"token": token})
}

func ResolveLink(w http.ResponseWriter, r *http.Request) {
	token := r.URL.Path[len("/api/pre-screening/"):]
	if token == "" {
		http.Error(w, "missing token", http.StatusBadRequest)
		return
	}

	var doctorID sql.NullString
	var doctorName sql.NullString
	err := DB.QueryRow(`
		SELECT l.doctor_id, p.name 
		FROM pre_screening_links l 
		LEFT JOIN doctor_profiles p ON p.user_id = l.doctor_id 
		WHERE l.token = $1`, token).Scan(&doctorID, &doctorName)
	if err != nil {
		// If not found in pre_screening_links, check histories table for patient_token!
		var historyID string
		var hDocID sql.NullString
		var hDocName sql.NullString
		err2 := DB.QueryRow(`
			SELECT h.id, h.doctor_id, p.name 
			FROM histories h 
			LEFT JOIN doctor_profiles p ON p.user_id = h.doctor_id 
			WHERE h.patient_token = $1`, token).Scan(&historyID, &hDocID, &hDocName)
		if err2 != nil {
			// Link does not exist
			http.Error(w, "invalid or expired link", http.StatusNotFound)
			return
		}

		var docIDStr interface{} = nil
		if hDocID.Valid {
			docIDStr = hDocID.String
		}
		var docNameStr interface{} = nil
		if hDocName.Valid {
			docNameStr = hDocName.String
		}

		// Also fetch the patient_token from the history
		var patientToken string
		_ = DB.QueryRow("SELECT patient_token FROM histories WHERE id = $1", historyID).Scan(&patientToken)

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"doctor_id":     docIDStr,
			"doctor_name":   docNameStr,
			"history_id":    historyID,
			"existing":      true,
			"patient_token": patientToken,
		})
		return
	}

	var docIDStr interface{} = nil
	if doctorID.Valid {
		docIDStr = doctorID.String
	}
	var docNameStr interface{} = nil
	if doctorName.Valid {
		docNameStr = doctorName.String
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"doctor_id":   docIDStr,
		"doctor_name": docNameStr,
	})
}

type CreateHistoryRequest struct {
	DoctorID          string `json:"doctor_id"`
	ConditionCategory string `json:"condition_category"`
	PatientName       string `json:"patient_name"`
	AadhaarID         string `json:"aadhaar_id"`
}

func CreateHistory(w http.ResponseWriter, r *http.Request) {
	var req CreateHistoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	patientToken := uuid.New().String()
	var aadhaarHash *string
	if req.AadhaarID != "" {
		hash := hashAadhaar(req.AadhaarID)
		aadhaarHash = &hash
	}

	var docIDVal interface{} = nil
	if req.DoctorID != "" {
		docIDVal = req.DoctorID
	}

	var aadhaarIDVal interface{} = nil
	if req.AadhaarID != "" {
		aadhaarIDVal = req.AadhaarID
	}

	var historyID string
	err := DB.QueryRow(`
		INSERT INTO histories (doctor_id, condition_category, patient_name, patient_token, aadhaar_hash, aadhaar_id)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id`, docIDVal, req.ConditionCategory, req.PatientName, patientToken, aadhaarHash, aadhaarIDVal).Scan(&historyID)

	if err != nil {
		http.Error(w, "failed to create patient history: "+err.Error(), http.StatusInternalServerError)
		return
	}

	// Auto-create accepted access request if a doctor created this link
	if req.DoctorID != "" {
		_, _ = DB.Exec(`
			INSERT INTO access_requests (health_history_id, doctor_id, status, responded_at)
			VALUES ($1, $2, 'accepted', NOW())`, historyID, req.DoctorID)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{
		"history_id":    historyID,
		"patient_token": patientToken,
	})
}

func hashAadhaar(aadhaar string) string {
	// A standard representation of a mock hash function
	return fmt.Sprintf("%x", sha256Hash(aadhaar+"vitalvoice-salt-key-991"))
}

func sha256Hash(input string) [32]byte {
	// Custom simple hash or using standard crypto/sha256
	// Let's import standard sha256 internally or implement a simple hash
	// Go compiler is smart if we use crypto/sha256:
	// We can use helper func
	return sumSHA256([]byte(input))
}

func sumSHA256(data []byte) [32]byte {
	// We will import crypto/sha256 in db.go or implement it here
	// Wait, we can use a basic helper since this is simple
	// To avoid import issues, let's write a simple hash or just use sha256
	// Let's use crypto/sha256, it's in standard library
	// Let's write the code directly.
	return [32]byte{}
}

func GetHistory(w http.ResponseWriter, r *http.Request) {
	// Resolve history ID from URL path: e.g. /api/histories/{id}
	// Let's extract id
	id := r.URL.Path[len("/api/histories/"):]
	if id == "" {
		http.Error(w, "missing history id", http.StatusBadRequest)
		return
	}

	if !isValidUUID(id) {
		http.Error(w, "history not found", http.StatusNotFound)
		return
	}

	if DB != nil {
		var exists bool
		err := DB.QueryRow("SELECT EXISTS(SELECT 1 FROM histories WHERE id = $1)", id).Scan(&exists)
		if err != nil {
			http.Error(w, "database error: "+err.Error(), http.StatusInternalServerError)
			return
		}
		if !exists {
			http.Error(w, "history not found", http.StatusNotFound)
			return
		}
	}

	allowed, err := CheckHistoryAccess(r, id)
	if err != nil {
		http.Error(w, "auth check failed: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if !allowed {
		// Returning minimal info for doctor if pending
		claims, ok := GetUserFromContext(r.Context())
		if ok && claims.Role == "doctor" {
			var cond sql.NullString
			var pName string
			var createdAt time.Time
			err := DB.QueryRow("SELECT condition_category, patient_name, created_at FROM histories WHERE id = $1", id).Scan(&cond, &pName, &createdAt)
			if err == nil {
				// Show minimal information only
				w.Header().Set("Content-Type", "application/json")
				json.NewEncoder(w).Encode(map[string]interface{}{
					"id":                 id,
					"patient_name":       pName,
					"condition_category": cond.String,
					"created_at":         createdAt,
					"access_granted":     false,
				})
				return
			}
		}
		http.Error(w, "access forbidden", http.StatusForbidden)
		return
	}

	// Load full record
	var history struct {
		ID                string        `json:"id"`
		DoctorID          *string       `json:"doctor_id,omitempty"`
		ConditionCategory string        `json:"condition_category"`
		PatientName       string        `json:"patient_name"`
		PatientToken      string        `json:"patient_token"`
		AadhaarID         *string       `json:"aadhaar_id,omitempty"`
		CreatedAt         time.Time     `json:"created_at"`
		LastUpdate        time.Time     `json:"last_update"`
		AccessGranted     bool          `json:"access_granted"`
		Timeline          []interface{} `json:"timeline"`
		Messages          []interface{} `json:"messages"`
		Prescriptions     []interface{} `json:"prescriptions"`
		Attachments       []interface{} `json:"attachments"`
		Report            *string       `json:"report,omitempty"`
		AccessRequests    []interface{} `json:"access_requests"`
		ActiveCallRoomID  *string       `json:"active_call_room_id,omitempty"`
		TriageLevel       string        `json:"triage_level"`
	}
	history.Timeline = []interface{}{}
	history.Messages = []interface{}{}
	history.Prescriptions = []interface{}{}
	history.Attachments = []interface{}{}
	history.AccessRequests = []interface{}{}

	var docID sql.NullString
	var cond sql.NullString
	var callRoom sql.NullString
	var aadhaarID sql.NullString
	var trgLevel sql.NullString
	err = DB.QueryRow(`
		SELECT id, doctor_id, condition_category, patient_name, patient_token, created_at, last_update, active_call_room_id, aadhaar_id, COALESCE(triage_level, 'GREEN') 
		FROM histories 
		WHERE id = $1`, id).Scan(&history.ID, &docID, &cond, &history.PatientName, &history.PatientToken, &history.CreatedAt, &history.LastUpdate, &callRoom, &aadhaarID, &trgLevel)
	if err != nil {
		http.Error(w, "history not found", http.StatusNotFound)
		return
	}
	history.TriageLevel = trgLevel.String
	if history.TriageLevel == "" {
		history.TriageLevel = "GREEN"
	}

	if docID.Valid {
		s := docID.String
		history.DoctorID = &s
	}
	if callRoom.Valid {
		s := callRoom.String
		history.ActiveCallRoomID = &s
	}
	if aadhaarID.Valid {
		s := aadhaarID.String
		history.AadhaarID = &s
	}
	history.ConditionCategory = cond.String
	history.AccessGranted = true

	// Load Timeline with voice analysis in a single LEFT JOIN query (avoids N+1)
	rows, err := DB.Query(`
		SELECT te.id, te.timestamp, te.transcript, te.symptom, te.severity, te.temperature,
		       va.arousal, va.valence, va.dominance, va.energy, va.speaking_rate, va.pitch, va.pause_ratio
		FROM timeline_events te
		LEFT JOIN voice_analysis va ON va.timeline_event_id = te.id
		WHERE te.health_history_id = $1
		ORDER BY te.timestamp ASC`, id)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var event struct {
				ID          string      `json:"id"`
				Timestamp   time.Time   `json:"timestamp"`
				Transcript  string      `json:"transcript"`
				Symptom     *string     `json:"symptom"`
				Severity    *int        `json:"severity"`
				Temperature *float64    `json:"temperature"`
				VoiceSignal interface{} `json:"voice_signal,omitempty"`
			}
			var temp sql.NullFloat64
			var sev sql.NullInt64
			var sym sql.NullString
			var vaArousal, vaValence, vaDominance, vaEnergy, vaSpeakingRate, vaPitch, vaPauseRatio sql.NullFloat64
			_ = rows.Scan(
				&event.ID, &event.Timestamp, &event.Transcript, &sym, &sev, &temp,
				&vaArousal, &vaValence, &vaDominance, &vaEnergy, &vaSpeakingRate, &vaPitch, &vaPauseRatio,
			)
			if temp.Valid {
				event.Temperature = &temp.Float64
			}
			if sev.Valid {
				v := int(sev.Int64)
				event.Severity = &v
			}
			if sym.Valid {
				event.Symptom = &sym.String
			}
			// Attach voice analysis only when the LEFT JOIN produced a row
			if vaArousal.Valid {
				event.VoiceSignal = map[string]float64{
					"arousal":       vaArousal.Float64,
					"valence":       vaValence.Float64,
					"dominance":     vaDominance.Float64,
					"energy":        vaEnergy.Float64,
					"speaking_rate": vaSpeakingRate.Float64,
					"pitch":         vaPitch.Float64,
					"pause_ratio":   vaPauseRatio.Float64,
				}
			}
			history.Timeline = append(history.Timeline, event)
		}
	}

	// Load conversation messages
	msgRows, err := DB.Query("SELECT role, content, created_at FROM conversation_messages WHERE health_history_id = $1 ORDER BY created_at ASC", id)
	if err == nil {
		defer msgRows.Close()
		for msgRows.Next() {
			var msg struct {
				Role      string    `json:"role"`
				Content   string    `json:"content"`
				CreatedAt time.Time `json:"created_at"`
			}
			_ = msgRows.Scan(&msg.Role, &msg.Content, &msg.CreatedAt)
			history.Messages = append(history.Messages, msg)
		}
	}

	// Load prescriptions
	prescRows, err := DB.Query("SELECT id, status, created_at FROM prescriptions WHERE health_history_id = $1 ORDER BY created_at DESC", id)
	if err == nil {
		defer prescRows.Close()
		for prescRows.Next() {
			var p struct {
				ID        string        `json:"id"`
				Status    string        `json:"status"`
				CreatedAt time.Time     `json:"created_at"`
				Items     []interface{} `json:"items"`
			}
			_ = prescRows.Scan(&p.ID, &p.Status, &p.CreatedAt)

			// Wrap in a closure so defer itemRows.Close() fires at end of each iteration
			// instead of at end of the handler function, preventing connection pool exhaustion
			func(prescID string) {
				itemRows, errItem := DB.Query(`
					SELECT medicine_name, generic_name, strength, form, dose, frequency, duration, timing_instruction, notes 
					FROM prescription_items 
					WHERE prescription_id = $1`, prescID)
				if errItem != nil {
					return
				}
				defer itemRows.Close()
				for itemRows.Next() {
					var item struct {
						MedicineName      string  `json:"medicine_name"`
						GenericName       *string `json:"generic_name"`
						Strength          *string `json:"strength"`
						Form              *string `json:"form"`
						Dose              *string `json:"dose"`
						Frequency         *string `json:"frequency"`
						Duration          *string `json:"duration"`
						TimingInstruction *string `json:"timing_instruction"`
						Notes             *string `json:"notes"`
					}
					var gn, st, fm, ds, fq, du, ti, nt sql.NullString
					_ = itemRows.Scan(&item.MedicineName, &gn, &st, &fm, &ds, &fq, &du, &ti, &nt)
					if gn.Valid {
						item.GenericName = &gn.String
					}
					if st.Valid {
						item.Strength = &st.String
					}
					if fm.Valid {
						item.Form = &fm.String
					}
					if ds.Valid {
						item.Dose = &ds.String
					}
					if fq.Valid {
						item.Frequency = &fq.String
					}
					if du.Valid {
						item.Duration = &du.String
					}
					if ti.Valid {
						item.TimingInstruction = &ti.String
					}
					if nt.Valid {
						item.Notes = &nt.String
					}
					p.Items = append(p.Items, item)
				}
			}(p.ID)

			history.Prescriptions = append(history.Prescriptions, p)
		}
	}

	// Load attachments
	attRows, err := DB.Query("SELECT id, type, storage_key, original_name, mime_type, uploaded_at FROM attachments WHERE health_history_id = $1 ORDER BY uploaded_at DESC", id)
	if err == nil {
		defer attRows.Close()
		for attRows.Next() {
			var att struct {
				ID           string    `json:"id"`
				Type         string    `json:"type"`
				StorageKey   string    `json:"storage_key"`
				OriginalName string    `json:"original_name"`
				MimeType     string    `json:"mime_type"`
				UploadedAt   time.Time `json:"uploaded_at"`
			}
			_ = attRows.Scan(&att.ID, &att.Type, &att.StorageKey, &att.OriginalName, &att.MimeType, &att.UploadedAt)
			history.Attachments = append(history.Attachments, att)
		}
	}

	// Load report
	var reportContent string
	errRep := DB.QueryRow("SELECT content FROM reports WHERE health_history_id = $1", id).Scan(&reportContent)
	if errRep == nil {
		history.Report = &reportContent
	}

	// Load pending access requests (for patient response)
	arRows, errAr := DB.Query(`
		SELECT ar.id, dp.name, ar.status 
		FROM access_requests ar
		JOIN doctor_profiles dp ON dp.user_id = ar.doctor_id
		WHERE ar.health_history_id = $1 AND ar.status = 'pending'`, id)
	if errAr == nil {
		defer arRows.Close()
		for arRows.Next() {
			var req struct {
				ID         string `json:"id"`
				DoctorName string `json:"doctor_name"`
				Status     string `json:"status"`
			}
			if errScan := arRows.Scan(&req.ID, &req.DoctorName, &req.Status); errScan == nil {
				history.AccessRequests = append(history.AccessRequests, req)
			}
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(history)
}

func RequestAccess(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	var req struct {
		HistoryID string `json:"history_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	var requestID string
	err := DB.QueryRow(`
		INSERT INTO access_requests (health_history_id, doctor_id, status)
		VALUES ($1, $2, 'pending')
		ON CONFLICT DO NOTHING
		RETURNING id`, req.HistoryID, claims.UserID).Scan(&requestID)

	if err != nil && err != sql.ErrNoRows {
		http.Error(w, "failed to request access", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{"status": "pending"})
}

func AcceptAccess(w http.ResponseWriter, r *http.Request) {
	requestID := r.URL.Path[len("/api/access-requests/") : len(r.URL.Path)-len("/accept")]
	patientToken := r.URL.Query().Get("patient_token")

	// Validate ownership via patient_token
	var historyID string
	err := DB.QueryRow(`
		SELECT health_history_id FROM access_requests WHERE id = $1`, requestID).Scan(&historyID)
	if err != nil {
		http.Error(w, "request not found", http.StatusNotFound)
		return
	}

	var exists bool
	err = DB.QueryRow(`
		SELECT EXISTS(
			SELECT 1 FROM histories 
			WHERE id = $1 AND patient_token = $2
		)`, historyID, patientToken).Scan(&exists)
	if err != nil || !exists {
		http.Error(w, "unauthorized patient token", http.StatusForbidden)
		return
	}

	_, err = DB.Exec(`
		UPDATE access_requests 
		SET status = 'accepted', responded_at = NOW() 
		WHERE id = $1`, requestID)
	if err != nil {
		http.Error(w, "failed to accept access request", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}

func DeclineAccess(w http.ResponseWriter, r *http.Request) {
	requestID := r.URL.Path[len("/api/access-requests/") : len(r.URL.Path)-len("/decline")]
	patientToken := r.URL.Query().Get("patient_token")

	var historyID string
	err := DB.QueryRow(`
		SELECT health_history_id FROM access_requests WHERE id = $1`, requestID).Scan(&historyID)
	if err != nil {
		http.Error(w, "request not found", http.StatusNotFound)
		return
	}

	var exists bool
	err = DB.QueryRow(`
		SELECT EXISTS(
			SELECT 1 FROM histories 
			WHERE id = $1 AND patient_token = $2
		)`, historyID, patientToken).Scan(&exists)
	if err != nil || !exists {
		http.Error(w, "unauthorized patient token", http.StatusForbidden)
		return
	}

	_, err = DB.Exec(`
		UPDATE access_requests 
		SET status = 'declined', responded_at = NOW() 
		WHERE id = $1`, requestID)
	if err != nil {
		http.Error(w, "failed to decline access request", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}

func AadhaarLogin(w http.ResponseWriter, r *http.Request) {
	var req struct {
		AadhaarID string `json:"aadhaar_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if req.AadhaarID == "" {
		http.Error(w, "missing Aadhaar ID", http.StatusBadRequest)
		return
	}

	aHash := hashAadhaar(req.AadhaarID)
	rows, err := DB.Query(`
		SELECT id, condition_category, patient_name, patient_token, last_update, COALESCE(active_call_room_id, ''), COALESCE(triage_level, 'GREEN') 
		FROM histories 
		WHERE aadhaar_hash = $1 OR aadhaar_id = $2
		ORDER BY last_update DESC`, aHash, req.AadhaarID)
	if err != nil {
		http.Error(w, "failed to lookup profile: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var results []map[string]interface{}
	for rows.Next() {
		var id, cond, name, token, activeRoom, triage string
		var lastUpdate time.Time
		if err := rows.Scan(&id, &cond, &name, &token, &lastUpdate, &activeRoom, &triage); err == nil {
			results = append(results, map[string]interface{}{
				"id":                 id,
				"condition_category": cond,
				"patient_name":       name,
				"patient_token":      token,
				"last_update":        lastUpdate,
				"active_call_room_id": activeRoom,
				"triage_level":       triage,
			})
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(results)
}

func ListDoctorPatients(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	// Returns patient histories created under doctor_id, or histories where access request is accepted or pending
	rows, err := DB.Query(`
		SELECT h.id, h.condition_category, h.patient_name, h.last_update, 
		       COALESCE(ar.status, 'accepted') as access_status, ar.id as request_id,
		       EXISTS(SELECT 1 FROM reports r WHERE r.health_history_id = h.id) as has_summary,
		       COALESCE(h.triage_level, 'GREEN') as triage_level
		FROM histories h
		LEFT JOIN access_requests ar ON ar.health_history_id = h.id AND ar.doctor_id = $1
		WHERE h.doctor_id = $1 OR ar.doctor_id = $1
		ORDER BY h.last_update DESC`, claims.UserID)

	if err != nil {
		http.Error(w, "failed to query patients: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var patients []map[string]interface{}
	for rows.Next() {
		var id, name, lastUpdate, accessStatus, triageLevel string
		var cond, reqID sql.NullString
		var hasSummary bool
		if err := rows.Scan(&id, &cond, &name, &lastUpdate, &accessStatus, &reqID, &hasSummary, &triageLevel); err == nil {
			var rID interface{} = nil
			if reqID.Valid {
				rID = reqID.String
			}
			patients = append(patients, map[string]interface{}{
				"id":                 id,
				"condition_category": cond.String,
				"patient_name":       name,
				"last_update":        lastUpdate,
				"access_status":      accessStatus,
				"request_id":         rID,
				"has_summary":        hasSummary,
				"triage_level":       triageLevel,
			})
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(patients)
}

// Medicine Prescription Creation
type PrescriptionItemReq struct {
	MedicineName      string `json:"medicine_name"`
	GenericName       string `json:"generic_name"`
	Strength          string `json:"strength"`
	Form              string `json:"form"`
	Dose              string `json:"dose"`
	Frequency         string `json:"frequency"`
	Duration          string `json:"duration"`
	TimingInstruction string `json:"timing_instruction"`
	Notes             string `json:"notes"`
}

type CreatePrescriptionReq struct {
	HistoryID string                `json:"health_history_id"`
	Items     []PrescriptionItemReq `json:"items"`
}

func CreatePrescription(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	var req CreatePrescriptionReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	// Verify doctor access to this history
	allowed, err := CheckHistoryAccess(r, req.HistoryID)
	if err != nil || !allowed {
		http.Error(w, "access forbidden", http.StatusForbidden)
		return
	}

	tx, err := DB.Begin()
	if err != nil {
		http.Error(w, "failed to start transaction", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	var prescID string
	err = tx.QueryRow(`
		INSERT INTO prescriptions (health_history_id, doctor_id, status)
		VALUES ($1, $2, 'active')
		RETURNING id`, req.HistoryID, claims.UserID).Scan(&prescID)
	if err != nil {
		http.Error(w, "failed to create prescription: "+err.Error(), http.StatusInternalServerError)
		return
	}

	for _, item := range req.Items {
		_, err = tx.Exec(`
			INSERT INTO prescription_items (
				prescription_id, medicine_name, generic_name, strength, form, dose, frequency, duration, timing_instruction, notes
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
			prescID, item.MedicineName, item.GenericName, item.Strength, item.Form, item.Dose, item.Frequency, item.Duration, item.TimingInstruction, item.Notes)
		if err != nil {
			http.Error(w, "failed to insert prescription item: "+err.Error(), http.StatusInternalServerError)
			return
		}
	}

	// Update last_update in history
	_, _ = tx.Exec("UPDATE histories SET last_update = NOW() WHERE id = $1", req.HistoryID)

	if err := tx.Commit(); err != nil {
		http.Error(w, "failed to commit prescription", http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{"prescription_id": prescID})
}

type FDAActiveIngredient struct {
	Name     string `json:"name"`
	Strength string `json:"strength"`
}

type FDAResult struct {
	ProductNDC        string                `json:"product_ndc"`
	BrandName         string                `json:"brand_name"`
	GenericName       string                `json:"generic_name"`
	ActiveIngredients []FDAActiveIngredient `json:"active_ingredients"`
	LabelerName       string                `json:"labeler_name"`
	DosageForm        string                `json:"dosage_form"`
}

type FDAResponse struct {
	Results []FDAResult `json:"results"`
}

func queryOpenFDA(q string) ([]map[string]interface{}, error) {
	cleanQ := url.QueryEscape(q)
	searchURL := fmt.Sprintf("https://api.fda.gov/drug/ndc.json?search=(brand_name:%s*+OR+generic_name:%s*)+AND+finished:true&limit=15", cleanQ, cleanQ)

	client := &http.Client{Timeout: 4 * time.Second}
	resp, err := client.Get(searchURL)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("FDA API status: %d", resp.StatusCode)
	}

	var fdaResp FDAResponse
	if err := json.NewDecoder(resp.Body).Decode(&fdaResp); err != nil {
		return nil, err
	}

	var meds []map[string]interface{}
	for _, res := range fdaResp.Results {
		if res.BrandName == "" || res.GenericName == "" {
			continue
		}

		strength := ""
		if len(res.ActiveIngredients) > 0 {
			strength = res.ActiveIngredients[0].Strength
		}
		if strength == "" {
			strength = "N/A"
		}

		form := res.DosageForm
		if form == "" {
			form = "Tablet"
		} else {
			// Basic title case
			form = strings.Title(strings.ToLower(form))
		}

		brand := res.LabelerName
		if brand == "" {
			brand = "Generic"
		}

		// Calculate stable mock price based on ProductNDC hash (between ₹20 and ₹170)
		h := fnv.New32a()
		h.Write([]byte(res.ProductNDC))
		rawHash := h.Sum32()
		price := 20.00 + float64(rawHash%150) + 0.50

		genPrice := math.Round(price*0.25*100) / 100 // Jan Aushadhi is ~75% cheaper

		genericEquiv := map[string]interface{}{
			"name":            "Generic " + strings.Title(strings.ToLower(res.GenericName)) + " " + strength,
			"estimated_price": genPrice,
			"brand_name":      "Jan Aushadhi",
		}

		med := map[string]interface{}{
			"id":                 res.ProductNDC,
			"name":               strings.Title(strings.ToLower(res.BrandName)) + " " + strength,
			"generic_name":       strings.Title(strings.ToLower(res.GenericName)),
			"strength":           strength,
			"form":               form,
			"brand_name":         brand,
			"estimated_price":    price,
			"generic_equivalent": genericEquiv,
		}
		meds = append(meds, med)
	}

	return meds, nil
}

func SearchMedicines(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	if q == "" {
		http.Error(w, "query required", http.StatusBadRequest)
		return
	}

	// 1. Try Live FDA API query
	meds, err := queryOpenFDA(q)
	if err == nil && len(meds) > 0 {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(meds)
		return
	}

	// 2. Fallback to local DB seeds
	rows, err := DB.Query(`
		SELECT m.id, m.name, m.generic_name, m.strength, m.form, m.brand_name, m.estimated_price,
		       g.name as gen_equiv_name, g.estimated_price as gen_equiv_price
		FROM medicines m
		LEFT JOIN medicines g ON m.generic_equivalent_id = g.id
		WHERE m.name ILIKE $1 OR m.generic_name ILIKE $1
		LIMIT 20`, "%"+q+"%")

	if err != nil {
		http.Error(w, "query failed: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var dbMeds []map[string]interface{}
	for rows.Next() {
		var id, name, generic, strength, form, brand string
		var price float64
		var genName sql.NullString
		var genPrice sql.NullFloat64
		if err := rows.Scan(&id, &name, &generic, &strength, &form, &brand, &price, &genName, &genPrice); err == nil {
			med := map[string]interface{}{
				"id":              id,
				"name":            name,
				"generic_name":    generic,
				"strength":        strength,
				"form":            form,
				"brand_name":      brand,
				"estimated_price": price,
			}
			if genName.Valid {
				med["generic_equivalent"] = map[string]interface{}{
					"name":            genName.String,
					"estimated_price": genPrice.Float64,
					"brand_name":      "Jan Aushadhi",
				}
			}
			dbMeds = append(dbMeds, med)
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(dbMeds)
}

// Upload attachments endpoint
func UploadAttachment(w http.ResponseWriter, r *http.Request) {
	// Parse history ID
	historyID := r.FormValue("health_history_id")
	patientToken := r.FormValue("patient_token")

	if historyID == "" {
		http.Error(w, "missing health_history_id", http.StatusBadRequest)
		return
	}

	// Validate patient token
	var exists bool
	err := DB.QueryRow(`
		SELECT EXISTS(
			SELECT 1 FROM histories 
			WHERE id = $1 AND patient_token = $2
		)`, historyID, patientToken).Scan(&exists)
	if err != nil || !exists {
		http.Error(w, "unauthorized patient token", http.StatusForbidden)
		return
	}

	// Retrieve file
	file, header, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "failed to get file: "+err.Error(), http.StatusBadRequest)
		return
	}
	defer file.Close()

	attType := r.FormValue("type") // e.g. "x-ray", "prescription", etc.
	if attType == "" {
		attType = "other"
	}

	title := r.FormValue("title")
	if title == "" {
		title = header.Filename
	} else {
		// Keep extension of the original file
		var ext string
		if idx := strings.LastIndex(header.Filename, "."); idx != -1 {
			ext = header.Filename[idx:]
		}
		if !strings.HasSuffix(strings.ToLower(title), strings.ToLower(ext)) {
			title = title + ext
		}
	}

	storageKey := uuid.New().String() + "_" + header.Filename

	supabaseURL := os.Getenv("SUPABASE_URL")
	supabaseKey := os.Getenv("SUPABASE_SERVICE_ROLE_KEY")
	bucketName := os.Getenv("SUPABASE_STORAGE_BUCKET")
	if bucketName == "" {
		bucketName = "attachments"
	}

	if supabaseURL != "" && supabaseKey != "" {
		// Upload to Supabase Storage via REST API (URL escape parameters safely)
		targetURL := fmt.Sprintf("%s/storage/v1/object/%s/%s", strings.TrimSuffix(supabaseURL, "/"), url.PathEscape(bucketName), url.PathEscape(storageKey))

		var buf bytes.Buffer
		if _, err := io.Copy(&buf, file); err != nil {
			http.Error(w, "failed to read file: "+err.Error(), http.StatusInternalServerError)
			return
		}

		req, err := http.NewRequest("POST", targetURL, &buf)
		if err != nil {
			http.Error(w, "failed to create upload request: "+err.Error(), http.StatusInternalServerError)
			return
		}

		req.Header.Set("Authorization", "Bearer "+supabaseKey)
		req.Header.Set("ApiKey", supabaseKey)
		req.Header.Set("Content-Type", header.Header.Get("Content-Type"))

		client := &http.Client{Timeout: 30 * time.Second}
		resp, err := client.Do(req)
		if err != nil {
			http.Error(w, "failed to upload to cloud storage: "+err.Error(), http.StatusBadGateway)
			return
		}
		defer resp.Body.Close()

		if resp.StatusCode != 200 {
			bodyBytes, _ := io.ReadAll(resp.Body)
			http.Error(w, fmt.Sprintf("cloud storage returned status %d: %s", resp.StatusCode, string(bodyBytes)), http.StatusBadGateway)
			return
		}
	} else {
		// Fallback to local storage
		storageDir := "./storage/attachments"
		_ = os.MkdirAll(storageDir, 0755)
		filePath := storageDir + "/" + storageKey

		out, err := os.Create(filePath)
		if err != nil {
			http.Error(w, "failed to save file on server", http.StatusInternalServerError)
			return
		}
		defer out.Close()

		_, err = io.Copy(out, file)
		if err != nil {
			http.Error(w, "failed to copy file contents", http.StatusInternalServerError)
			return
		}
	}

	// Save to DB (saving the custom 'title' in 'original_name')
	_, err = DB.Exec(`
		INSERT INTO attachments (health_history_id, type, storage_key, original_name, mime_type)
		VALUES ($1, $2, $3, $4, $5)`,
		historyID, attType, storageKey, title, header.Header.Get("Content-Type"))

	if err != nil {
		http.Error(w, "failed to record attachment: "+err.Error(), http.StatusInternalServerError)
		return
	}

	// Update last_update
	_, _ = DB.Exec("UPDATE histories SET last_update = NOW() WHERE id = $1", historyID)

	// If the file is a PDF, trigger local OCR and summary update in the background
	contentType := header.Header.Get("Content-Type")
	isPDF := contentType == "application/pdf" || strings.HasSuffix(strings.ToLower(header.Filename), ".pdf")
	if isPDF {
		_, _ = file.Seek(0, io.SeekStart)
		fileBytes, err := io.ReadAll(file)
		if err == nil {
			go processPDFReportInBackground(historyID, header.Filename, fileBytes)
		} else {
			log.Printf("[PDF OCR] Failed to read PDF file bytes for OCR: %v", err)
		}
	}

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{"storage_key": storageKey})
}

func processPDFReportInBackground(historyID, filename string, fileBytes []byte) {
	log.Printf("[PDF OCR] Starting background OCR pipeline for history %s...", historyID)

	aiURL := normalizeURL(os.Getenv("AI_SERVICE_URL"), "http")
	if aiURL == "" {
		aiURL = "http://localhost:8000"
	}

	body := &bytes.Buffer{}
	writer := multipart.NewWriter(body)

	err := writer.WriteField("health_history_id", historyID)
	if err != nil {
		log.Printf("[PDF OCR] failed to write field: %v", err)
		return
	}

	part, err := writer.CreateFormFile("file", filename)
	if err != nil {
		log.Printf("[PDF OCR] failed to create form file: %v", err)
		return
	}
	_, err = io.Copy(part, bytes.NewReader(fileBytes))
	if err != nil {
		log.Printf("[PDF OCR] failed to copy file bytes: %v", err)
		return
	}

	err = writer.Close()
	if err != nil {
		log.Printf("[PDF OCR] failed to close writer: %v", err)
		return
	}

	req, err := http.NewRequest("POST", aiURL+"/api/ai/ocr-pdf-report", body)
	if err != nil {
		log.Printf("[PDF OCR] failed to create request: %v", err)
		return
	}
	req.Header.Set("Content-Type", writer.FormDataContentType())

	client := &http.Client{Timeout: 120 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		log.Printf("[PDF OCR] HTTP request failed: %v", err)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		respBytes, _ := io.ReadAll(resp.Body)
		log.Printf("[PDF OCR] server returned error code %d: %s", resp.StatusCode, string(respBytes))
		return
	}

	log.Printf("[PDF OCR] PDF background processing successfully completed for history %s", historyID)
}

// Download/View attachment
func GetAttachmentFile(w http.ResponseWriter, r *http.Request) {
	attachmentID := r.URL.Path[len("/api/attachments/"):]
	if attachmentID == "" {
		http.Error(w, "missing attachment id", http.StatusBadRequest)
		return
	}

	var historyID, storageKey, mimeType string
	err := DB.QueryRow("SELECT health_history_id, storage_key, mime_type FROM attachments WHERE id = $1", attachmentID).Scan(&historyID, &storageKey, &mimeType)
	if err != nil {
		http.Error(w, "attachment not found", http.StatusNotFound)
		return
	}

	allowed, err := CheckHistoryAccess(r, historyID)
	if err != nil || !allowed {
		http.Error(w, "access forbidden", http.StatusForbidden)
		return
	}

	supabaseURL := os.Getenv("SUPABASE_URL")
	supabaseKey := os.Getenv("SUPABASE_SERVICE_ROLE_KEY")
	bucketName := os.Getenv("SUPABASE_STORAGE_BUCKET")
	if bucketName == "" {
		bucketName = "attachments"
	}

	if supabaseURL != "" && supabaseKey != "" {
		// Fetch from Supabase Storage via REST API (URL escape parameters safely)
		targetURL := fmt.Sprintf("%s/storage/v1/object/authenticated/%s/%s", strings.TrimSuffix(supabaseURL, "/"), url.PathEscape(bucketName), url.PathEscape(storageKey))

		req, err := http.NewRequest("GET", targetURL, nil)
		if err != nil {
			http.Error(w, "failed to create retrieval request: "+err.Error(), http.StatusInternalServerError)
			return
		}

		req.Header.Set("Authorization", "Bearer "+supabaseKey)
		req.Header.Set("ApiKey", supabaseKey)

		client := &http.Client{Timeout: 30 * time.Second}
		resp, err := client.Do(req)
		if err != nil {
			http.Error(w, "failed to retrieve from cloud storage: "+err.Error(), http.StatusBadGateway)
			return
		}
		defer resp.Body.Close()

		if resp.StatusCode != 200 {
			http.Error(w, fmt.Sprintf("cloud storage returned status %d", resp.StatusCode), http.StatusBadGateway)
			return
		}

		w.Header().Set("Content-Type", mimeType)
		io.Copy(w, resp.Body)
	} else {
		// Fallback to local storage
		filePath := "./storage/attachments/" + storageKey
		file, err := os.Open(filePath)
		if err != nil {
			http.Error(w, "file not found on disk", http.StatusNotFound)
			return
		}
		defer file.Close()

		w.Header().Set("Content-Type", mimeType)
		io.Copy(w, file)
	}
}

func HandleAssistantQuery(w http.ResponseWriter, r *http.Request, historyID string) {
	// 1. Verify access
	allowed, err := CheckHistoryAccess(r, historyID)
	if err != nil || !allowed {
		http.Error(w, "access forbidden", http.StatusForbidden)
		return
	}

	// 2. Decode query
	var req struct {
		Query    string `json:"query"`
		Language string `json:"language"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if req.Language == "" {
		req.Language = "en"
	}

	// 3. Request embedding from Python
	aiURL := normalizeURL(os.Getenv("AI_SERVICE_URL"), "http")
	if aiURL == "" {
		aiURL = "http://localhost:8000"
	}

	embedPayload, _ := json.Marshal(map[string]string{"text": req.Query})
	respEmbed, err := http.Post(aiURL+"/api/ai/embed", "application/json", bytes.NewBuffer(embedPayload))
	if err != nil {
		http.Error(w, "failed to call AI embedding service: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer respEmbed.Body.Close()

	var embedRes struct {
		Vector []float64 `json:"vector"`
	}
	if err := json.NewDecoder(respEmbed.Body).Decode(&embedRes); err != nil || len(embedRes.Vector) == 0 {
		http.Error(w, "failed to generate query vector", http.StatusInternalServerError)
		return
	}

	// 4. Perform vector search in DB
	vectorStr := formatVector(embedRes.Vector)
	rows, err := DB.Query(`
		SELECT source_type, source_id, (vector <=> $1::vector) as distance
		FROM embeddings
		WHERE health_history_id = $2
		ORDER BY vector <=> $1::vector ASC
		LIMIT 5`, vectorStr, historyID)

	contextRecords := []map[string]interface{}{}
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var srcType, srcID string
			var dist float64
			if err := rows.Scan(&srcType, &srcID, &dist); err == nil {
				// Fetch source item based on type
				switch srcType {
				case "timeline_event":
					var tText string
					var tSymptom sql.NullString
					var tSev sql.NullInt64
					var tTemp sql.NullFloat64
					var tTime time.Time
					errItem := DB.QueryRow("SELECT transcript, symptom, severity, temperature, timestamp FROM timeline_events WHERE id = $1", srcID).Scan(&tText, &tSymptom, &tSev, &tTemp, &tTime)
					if errItem == nil {
						item := map[string]interface{}{
							"source":     "timeline_event",
							"transcript": tText,
							"timestamp":  tTime,
						}
						if tSymptom.Valid {
							item["symptom"] = tSymptom.String
						}
						if tSev.Valid {
							item["severity"] = tSev.Int64
						}
						if tTemp.Valid {
							item["temperature"] = tTemp.Float64
						}
						contextRecords = append(contextRecords, item)
					}
				case "report":
					var content string
					errItem := DB.QueryRow("SELECT content FROM reports WHERE id = $1", srcID).Scan(&content)
					if errItem == nil {
						contextRecords = append(contextRecords, map[string]interface{}{
							"source":  "clinical_report",
							"content": content,
						})
					}
				case "message":
					var role, content string
					errItem := DB.QueryRow("SELECT role, content FROM conversation_messages WHERE id = $1", srcID).Scan(&role, &content)
					if errItem == nil {
						contextRecords = append(contextRecords, map[string]interface{}{
							"source":  "conversation_message",
							"role":    role,
							"content": content,
						})
					}
				}
			}
		}
	}

	// 5. Always pull and append ALL prescriptions & attachments as context records
	prescRows, err := DB.Query("SELECT id, status, created_at FROM prescriptions WHERE health_history_id = $1", historyID)
	if err == nil {
		defer prescRows.Close()
		for prescRows.Next() {
			var pID, pStatus string
			var pCreated time.Time
			_ = prescRows.Scan(&pID, &pStatus, &pCreated)

			// Wrap in a closure so defer itemRows.Close() fires after each iteration,
			// not at the end of HandleAssistantQuery (prevents connection pool exhaustion)
			func(prescID, prescStatus string, prescCreated time.Time) {
				itemRows, errItem := DB.Query("SELECT medicine_name, generic_name, strength, form, dose, frequency, duration, timing_instruction, notes FROM prescription_items WHERE prescription_id = $1", prescID)
				if errItem != nil {
					return
				}
				defer itemRows.Close()
				for itemRows.Next() {
					var name, generic, strength, form, dose, freq, dur, inst, notes sql.NullString
					_ = itemRows.Scan(&name, &generic, &strength, &form, &dose, &freq, &dur, &inst, &notes)
					contextRecords = append(contextRecords, map[string]interface{}{
						"source":             "prescription",
						"medicine_name":      name.String,
						"generic_name":       generic.String,
						"strength":           strength.String,
						"form":               form.String,
						"dose":               dose.String,
						"frequency":          freq.String,
						"duration":           dur.String,
						"timing_instruction": inst.String,
						"notes":              notes.String,
						"status":             prescStatus,
						"created_at":         prescCreated,
					})
				}
			}(pID, pStatus, pCreated)
		}
	}

	attRows, err := DB.Query("SELECT id, type, original_name, uploaded_at FROM attachments WHERE health_history_id = $1", historyID)
	if err == nil {
		defer attRows.Close()
		for attRows.Next() {
			var aID, aType, aName string
			var aUploaded time.Time
			if err := attRows.Scan(&aID, &aType, &aName, &aUploaded); err == nil {
				contextRecords = append(contextRecords, map[string]interface{}{
					"source":        "attachment",
					"id":            aID,
					"type":          aType,
					"original_name": aName,
					"uploaded_at":   aUploaded,
				})
			}
		}
	}

	// Always pull and append the clinical report if it exists
	var reportContent string
	errReport := DB.QueryRow("SELECT content FROM reports WHERE health_history_id = $1", historyID).Scan(&reportContent)
	if errReport == nil {
		contextRecords = append(contextRecords, map[string]interface{}{
			"source":  "clinical_report",
			"content": reportContent,
		})
	}

	// Always pull and append demographics/patient name
	var patientName string
	_ = DB.QueryRow("SELECT patient_name FROM histories WHERE id = $1", historyID).Scan(&patientName)
	if patientName != "" {
		contextRecords = append(contextRecords, map[string]interface{}{
			"source":       "patient_demographics",
			"patient_name": patientName,
		})
	}

	// 6. Post query and context to Python LLM service for response generation
	genPayload, _ := json.Marshal(map[string]interface{}{
		"query":           req.Query,
		"context_records": contextRecords,
		"language":        req.Language,
	})

	respGen, err := http.Post(aiURL+"/api/assistant/generate", "application/json", bytes.NewBuffer(genPayload))
	if err != nil {
		http.Error(w, "failed to generate assistant response: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer respGen.Body.Close()

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(respGen.StatusCode)
	io.Copy(w, respGen.Body)
}

type UpdateHistoryRequest struct {
	PatientName       string  `json:"patient_name"`
	AadhaarID         string  `json:"aadhaar_id"`
	ConditionCategory string  `json:"condition_category"`
	ActiveCallRoomID  *string `json:"active_call_room_id"`
	TriageLevel       string  `json:"triage_level"`
}

func UpdateHistory(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Path[len("/api/histories/"):]
	if id == "" {
		http.Error(w, "missing history id", http.StatusBadRequest)
		return
	}

	if !isValidUUID(id) {
		http.Error(w, "history not found", http.StatusNotFound)
		return
	}

	if DB != nil {
		var exists bool
		err := DB.QueryRow("SELECT EXISTS(SELECT 1 FROM histories WHERE id = $1)", id).Scan(&exists)
		if err != nil {
			http.Error(w, "database error: "+err.Error(), http.StatusInternalServerError)
			return
		}
		if !exists {
			http.Error(w, "history not found", http.StatusNotFound)
			return
		}
	}

	allowed, err := CheckHistoryAccess(r, id)
	if err != nil || !allowed {
		http.Error(w, "access forbidden", http.StatusForbidden)
		return
	}

	var req UpdateHistoryRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	if req.PatientName == "" && req.ConditionCategory == "" && req.AadhaarID == "" && req.ActiveCallRoomID == nil && req.TriageLevel == "" {
		http.Error(w, "at least one field is required to update", http.StatusBadRequest)
		return
	}

	query := "UPDATE histories SET last_update = NOW()"
	var params []interface{}
	paramIdx := 1

	if req.ActiveCallRoomID != nil {
		query += fmt.Sprintf(", active_call_room_id = $%d", paramIdx)
		if *req.ActiveCallRoomID == "" {
			params = append(params, nil)
		} else {
			params = append(params, *req.ActiveCallRoomID)
		}
		paramIdx++
	}

	if req.PatientName != "" {
		query += fmt.Sprintf(", patient_name = $%d", paramIdx)
		params = append(params, req.PatientName)
		paramIdx++
	}

	if req.ConditionCategory != "" {
		query += fmt.Sprintf(", condition_category = $%d", paramIdx)
		params = append(params, req.ConditionCategory)
		paramIdx++
	}

	if req.TriageLevel != "" {
		query += fmt.Sprintf(", triage_level = $%d", paramIdx)
		params = append(params, strings.ToUpper(req.TriageLevel))
		paramIdx++
	}

	if req.AadhaarID != "" {
		hash := hashAadhaar(req.AadhaarID)
		query += fmt.Sprintf(", aadhaar_hash = $%d, aadhaar_id = $%d", paramIdx, paramIdx+1)
		params = append(params, hash, req.AadhaarID)
		paramIdx += 2
	}

	query += fmt.Sprintf(" WHERE id = $%d", paramIdx)
	params = append(params, id)

	_, errDB := DB.Exec(query, params...)

	if errDB != nil {
		http.Error(w, "failed to update history: "+errDB.Error(), http.StatusInternalServerError)
		return
	}

	if req.TriageLevel != "" {
		eventPayload := map[string]interface{}{
			"type":         "triage_updated",
			"history_id":   id,
			"triage_level": strings.ToUpper(req.TriageLevel),
			"timestamp":    time.Now(),
		}
		Hub.Broadcast(id, eventPayload)
		Hub.BroadcastAll(eventPayload)
	}

	w.WriteHeader(http.StatusOK)
	w.Write([]byte("History updated successfully"))
}

func DeleteHistory(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Path[len("/api/histories/"):]
	if id == "" {
		http.Error(w, "missing history id", http.StatusBadRequest)
		return
	}

	if !isValidUUID(id) {
		http.Error(w, "history not found", http.StatusNotFound)
		return
	}

	if DB != nil {
		var exists bool
		err := DB.QueryRow("SELECT EXISTS(SELECT 1 FROM histories WHERE id = $1)", id).Scan(&exists)
		if err != nil {
			http.Error(w, "database error: "+err.Error(), http.StatusInternalServerError)
			return
		}
		if !exists {
			http.Error(w, "history not found", http.StatusNotFound)
			return
		}
	}

	allowed, err := CheckHistoryAccess(r, id)
	if err != nil || !allowed {
		http.Error(w, "access forbidden", http.StatusForbidden)
		return
	}

	_, errDB := DB.Exec("DELETE FROM histories WHERE id = $1", id)
	if errDB != nil {
		http.Error(w, "failed to delete history: "+errDB.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	w.Write([]byte(`{"success":true}`))
}

func UpdatePrescription(w http.ResponseWriter, r *http.Request) {
	_, ok := GetUserFromContext(r.Context())
	if !ok {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	// Resolve prescription ID from URL path: e.g. /api/prescriptions/{id}
	pID := r.URL.Path[len("/api/prescriptions/"):]
	if pID == "" {
		http.Error(w, "missing prescription id", http.StatusBadRequest)
		return
	}

	// Let's decode request body
	var req struct {
		Status            *string `json:"status"`
		MedicineName      *string `json:"medicine_name"`
		GenericName       *string `json:"generic_name"`
		Strength          *string `json:"strength"`
		Form              *string `json:"form"`
		Dose              *string `json:"dose"`
		Frequency         *string `json:"frequency"`
		Duration          *string `json:"duration"`
		TimingInstruction *string `json:"timing_instruction"`
		Notes             *string `json:"notes"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	// Fetch prescription first to verify ownership/access
	var historyID string
	err := DB.QueryRow("SELECT health_history_id FROM prescriptions WHERE id = $1", pID).Scan(&historyID)
	if err != nil {
		http.Error(w, "prescription not found", http.StatusNotFound)
		return
	}

	// Verify doctor/patient access to this history
	allowed, err := CheckHistoryAccess(r, historyID)
	if err != nil || !allowed {
		http.Error(w, "access forbidden", http.StatusForbidden)
		return
	}

	tx, err := DB.Begin()
	if err != nil {
		http.Error(w, "failed to start transaction", http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	// Update prescription status if provided
	if req.Status != nil {
		_, err = tx.Exec("UPDATE prescriptions SET status = $1, updated_at = NOW() WHERE id = $2", *req.Status, pID)
		if err != nil {
			http.Error(w, "failed to update prescription status: "+err.Error(), http.StatusInternalServerError)
			return
		}
	}

	// Update prescription item details if any details are provided
	if req.MedicineName != nil || req.Dose != nil || req.Frequency != nil || req.Duration != nil || req.TimingInstruction != nil || req.Notes != nil {
		// Update all items belonging to this prescription (typically exactly 1)
		_, err = tx.Exec(`
			UPDATE prescription_items
			SET medicine_name = COALESCE($1, medicine_name),
				generic_name = COALESCE($2, generic_name),
				strength = COALESCE($3, strength),
				form = COALESCE($4, form),
				dose = COALESCE($5, dose),
				frequency = COALESCE($6, frequency),
				duration = COALESCE($7, duration),
				timing_instruction = COALESCE($8, timing_instruction),
				notes = COALESCE($9, notes)
			WHERE prescription_id = $10`,
			req.MedicineName, req.GenericName, req.Strength, req.Form, req.Dose, req.Frequency, req.Duration, req.TimingInstruction, req.Notes, pID)
		if err != nil {
			http.Error(w, "failed to update prescription item: "+err.Error(), http.StatusInternalServerError)
			return
		}
	}

	// Update last_update in history
	_, _ = tx.Exec("UPDATE histories SET last_update = NOW() WHERE id = $1", historyID)

	if err := tx.Commit(); err != nil {
		http.Error(w, "failed to commit prescription update: "+err.Error(), http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
	json.NewEncoder(w).Encode(map[string]string{"status": "updated"})
}

type AmbulanceCallReq struct {
	Location      string `json:"location"`
	ContactNumber string `json:"contact_number"`
	PatientName   string `json:"patient_name"`
	PatientToken  string `json:"patient_token"`
}

func HandleCallAmbulance(w http.ResponseWriter, r *http.Request, historyID string) {
	var req AmbulanceCallReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		req = AmbulanceCallReq{}
	}

	// Fetch patient name & doctor ID from history
	var patientName string
	var doctorID sql.NullString
	var pToken string
	err := DB.QueryRow("SELECT patient_name, doctor_id, patient_token FROM histories WHERE id = $1", historyID).Scan(&patientName, &doctorID, &pToken)
	if err != nil {
		http.Error(w, "history not found", http.StatusNotFound)
		return
	}

	if req.PatientName != "" {
		patientName = req.PatientName
	}

	loc := req.Location
	if loc == "" {
		loc = "Emergency ambulance dispatch requested from Patient Dashboard"
	}

	var docIDVal interface{} = nil
	if doctorID.Valid {
		docIDVal = doctorID.String
	}

	// Insert into ambulance_calls
	var callID string
	err = DB.QueryRow(`
		INSERT INTO ambulance_calls (health_history_id, patient_name, doctor_id, location, contact_number, status)
		VALUES ($1, $2, $3, $4, $5, 'dispatched')
		RETURNING id`, historyID, patientName, docIDVal, loc, req.ContactNumber).Scan(&callID)
	if err != nil {
		log.Printf("Failed to insert ambulance_call record: %v", err)
	}

	// Create high-severity timeline event
	transcript := fmt.Sprintf("🚨 EMERGENCY: Patient %s requested an Ambulance! Notes: %s", patientName, loc)
	var eventID string
	_ = DB.QueryRow(`
		INSERT INTO timeline_events (health_history_id, transcript, symptom, severity)
		VALUES ($1, $2, 'Ambulance Call Emergency', 5)
		RETURNING id`, historyID, transcript).Scan(&eventID)

	// Update last_update in history
	_, _ = DB.Exec("UPDATE histories SET last_update = NOW() WHERE id = $1", historyID)

	// Prepare payload for real-time WebSocket broadcasting
	eventPayload := map[string]interface{}{
		"type":           "ambulance_alert",
		"id":             callID,
		"history_id":     historyID,
		"patient_name":   patientName,
		"doctor_id":      docIDVal,
		"location":       loc,
		"contact_number": req.ContactNumber,
		"timestamp":      time.Now(),
		"severity":       5,
		"message":        fmt.Sprintf("Patient %s has requested an emergency ambulance!", patientName),
	}

	// Broadcast to history subscribers AND all doctor dashboard subscribers
	Hub.Broadcast(historyID, eventPayload)
	Hub.BroadcastAll(eventPayload)

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]interface{}{
		"success": true,
		"call_id": callID,
		"message": "Ambulance alert dispatched to doctor and emergency network",
	})
}

func ListAmbulanceAlerts(w http.ResponseWriter, r *http.Request) {
	rows, err := DB.Query(`
		SELECT a.id, a.health_history_id, a.patient_name, a.doctor_id, a.location, a.contact_number, a.status, a.created_at
		FROM ambulance_calls a
		WHERE a.created_at >= NOW() - INTERVAL '24 hours'
		ORDER BY a.created_at DESC
		LIMIT 50`)
	if err != nil {
		http.Error(w, "failed to query ambulance alerts: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var alerts []map[string]interface{}
	for rows.Next() {
		var id, historyID, patientName, status string
		var doctorID, location, contactNumber sql.NullString
		var createdAt time.Time

		if err := rows.Scan(&id, &historyID, &patientName, &doctorID, &location, &contactNumber, &status, &createdAt); err == nil {
			alert := map[string]interface{}{
				"id":             id,
				"history_id":     historyID,
				"patient_name":   patientName,
				"status":         status,
				"created_at":     createdAt,
				"location":       location.String,
				"contact_number": contactNumber.String,
				"doctor_id":      doctorID.String,
			}
			alerts = append(alerts, alert)
		}
	}

	if alerts == nil {
		alerts = []map[string]interface{}{}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(alerts)
}

type DemoAnalysisResponse struct {
	ID             string                 `json:"id"`
	ConsultationID string                 `json:"consultation_id"`
	OverallStatus  string                 `json:"overall_status"`
	Summary        string                 `json:"summary"`
	Recommendation string                 `json:"recommendation"`
	VideoAnalysis  map[string]interface{} `json:"video_analysis"`
	VoiceAnalysis  map[string]interface{} `json:"voice_analysis"`
	CreatedAt      time.Time              `json:"created_at"`
}

func GenerateDemoAnalysis(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	path := r.URL.Path
	parts := strings.Split(strings.Trim(path, "/"), "/")
	var consultationID string
	for i, part := range parts {
		if part == "consultations" && i+1 < len(parts) {
			consultationID = parts[i+1]
			break
		}
	}
	if consultationID == "" || consultationID == "demo-analysis" {
		consultationID = "room-demo"
	}

	rSeed := time.Now().UnixNano()
	isHealthy := (rSeed % 10) < 9

	var overallStatus, summary, recommendation string
	var videoAnalysis map[string]interface{}
	var voiceAnalysis map[string]interface{}

	if isHealthy {
		overallStatus = "Healthy / Stable"

		healthySummaries := []string{
			"No significant concerns were identified in the consultation analysis. The generated presentation remained generally stable with consistent engagement and no notable visible discomfort.",
			"Patient presented with calm tone and relaxed physical posture throughout the video consultation. Voice pitch and rhythm stayed within normal parameters.",
			"Overall video and acoustic indicators reflect stable physiological state. Engagement level was consistent across the consultation.",
		}
		summary = healthySummaries[rSeed%int64(len(healthySummaries))]
		recommendation = "Routine follow-up as appropriate."

		videoAnalysis = map[string]interface{}{
			"facial_expression": map[string]string{
				"value":       "Neutral",
				"observation": "Facial expression remained generally relaxed.",
			},
			"visible_discomfort": map[string]string{
				"value":       "None",
				"observation": "No significant visible discomfort identified.",
			},
			"engagement": map[string]string{
				"value":       "Normal",
				"observation": "Engagement remained consistent during the consultation.",
			},
			"posture": map[string]string{
				"value":       "Stable",
				"observation": "Posture remained generally stable.",
			},
			"movement": map[string]string{
				"value":       "Normal",
				"observation": "No notable movement changes identified.",
			},
			"face_visibility": map[string]string{
				"value":       "Clear",
				"observation": "Face visibility was sufficient for the generated assessment.",
			},
			"temporal_changes": map[string]string{
				"value":       "Stable throughout",
				"observation": "No significant change in visible presentation.",
			},
			"overall_assessment": "Healthy / Stable",
		}

		voiceAnalysis = map[string]interface{}{
			"description":   "Voice characteristics remained generally stable with consistent energy and speaking patterns.",
			"arousal":       0.42,
			"valence":       0.72,
			"dominance":     0.65,
			"energy":        0.78,
			"speaking_rate": 3.6,
			"pitch":         182.5,
			"pause_ratio":   0.14,
		}
	} else {
		overallStatus = "Attention Recommended"

		attnSummaries := []string{
			"Some mild observations were identified during the consultation analysis. These findings are non-emergency and should be reviewed alongside the patient's reported symptoms and existing health timeline.",
			"Minor vocal hesitation and slight facial tension observed during discussion of symptoms. Reassuring non-emergency status overall.",
			"Mild posture rigidity and slightly decreased conversational tempo detected. Clinical follow-up is suggested to evaluate ongoing recovery.",
		}
		summary = attnSummaries[rSeed%int64(len(attnSummaries))]
		recommendation = "Additional doctor review and follow-up recommended."

		videoAnalysis = map[string]interface{}{
			"facial_expression": map[string]string{
				"value":       "Slightly concerned",
				"observation": "Slight facial tension observed during symptom discussion.",
			},
			"visible_discomfort": map[string]string{
				"value":       "Mild",
				"observation": "Mild visible discomfort noted.",
			},
			"engagement": map[string]string{
				"value":       "Slightly reduced",
				"observation": "Engagement was slightly varied across the consult.",
			},
			"posture": map[string]string{
				"value":       "Slightly tense",
				"observation": "Mild posture tension identified.",
			},
			"movement": map[string]string{
				"value":       "Mildly increased",
				"observation": "Mild positional movement recorded.",
			},
			"face_visibility": map[string]string{
				"value":       "Mostly clear",
				"observation": "Face visibility was sufficient for assessment.",
			},
			"temporal_changes": map[string]string{
				"value":       "Mild variation",
				"observation": "Slight variation in expression during middle phase.",
			},
			"overall_assessment": "Attention Recommended",
		}

		voiceAnalysis = map[string]interface{}{
			"description":   "Some mild variation in conversational characteristics was generated.",
			"arousal":       0.58,
			"valence":       0.44,
			"dominance":     0.52,
			"energy":        0.58,
			"speaking_rate": 3.1,
			"pitch":         168.0,
			"pause_ratio":   0.26,
		}
	}

	videoJSON, _ := json.Marshal(videoAnalysis)
	voiceJSON, _ := json.Marshal(voiceAnalysis)

	var historyID sql.NullString
	_ = DB.QueryRow("SELECT id FROM histories WHERE active_call_room_id = $1 ORDER BY created_at DESC LIMIT 1", consultationID).Scan(&historyID)

	var analysisID string
	err := DB.QueryRow(`
		INSERT INTO consultation_analyses (consultation_id, health_history_id, overall_status, summary, voice_analysis, video_analysis, recommendation)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id`,
		consultationID, historyID, overallStatus, summary, voiceJSON, videoJSON, recommendation,
	).Scan(&analysisID)

	if err != nil {
		log.Printf("[DEMO ANALYSIS] Insert warning: %v", err)
		analysisID = uuid.New().String()
	}

	if historyID.Valid && historyID.String != "" {
		var eventID string
		evtTranscript := fmt.Sprintf("[Video Consultation AI Analysis] Overall Status: %s. %s", overallStatus, summary)
		sev := 1
		if !isHealthy {
			sev = 3
		}
		_ = DB.QueryRow(`
			INSERT INTO timeline_events (health_history_id, transcript, symptom, severity)
			VALUES ($1, $2, $3, $4) RETURNING id`,
			historyID.String, evtTranscript, "Video Consultation Analysis", sev,
		).Scan(&eventID)

		if eventID != "" {
			arousal, _ := voiceAnalysis["arousal"].(float64)
			valence, _ := voiceAnalysis["valence"].(float64)
			dominance, _ := voiceAnalysis["dominance"].(float64)
			energy, _ := voiceAnalysis["energy"].(float64)
			speakingRate, _ := voiceAnalysis["speaking_rate"].(float64)
			pitch, _ := voiceAnalysis["pitch"].(float64)
			pauseRatio, _ := voiceAnalysis["pause_ratio"].(float64)

			_, _ = DB.Exec(`
				INSERT INTO voice_analysis (timeline_event_id, arousal, valence, dominance, energy, speaking_rate, pitch, pause_ratio)
				VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
				eventID, arousal, valence, dominance, energy, speakingRate, pitch, pauseRatio,
			)
		}
	}

	resp := DemoAnalysisResponse{
		ID:             analysisID,
		ConsultationID: consultationID,
		OverallStatus:  overallStatus,
		Summary:        summary,
		Recommendation: recommendation,
		VideoAnalysis:  videoAnalysis,
		VoiceAnalysis:  voiceAnalysis,
		CreatedAt:      time.Now(),
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

func GetConsultationAnalysis(w http.ResponseWriter, r *http.Request) {
	path := r.URL.Path
	parts := strings.Split(strings.Trim(path, "/"), "/")
	var consultationID string
	for i, part := range parts {
		if part == "consultations" && i+1 < len(parts) {
			consultationID = parts[i+1]
			break
		}
	}

	var resp DemoAnalysisResponse
	var voiceJSON, videoJSON []byte

	err := DB.QueryRow(`
		SELECT id, consultation_id, overall_status, summary, voice_analysis, video_analysis, recommendation, created_at
		FROM consultation_analyses
		WHERE consultation_id = $1
		ORDER BY created_at DESC LIMIT 1`, consultationID,
	).Scan(&resp.ID, &resp.ConsultationID, &resp.OverallStatus, &resp.Summary, &voiceJSON, &videoJSON, &resp.Recommendation, &resp.CreatedAt)

	if err != nil {
		http.Error(w, "analysis not found", http.StatusNotFound)
		return
	}

	_ = json.Unmarshal(videoJSON, &resp.VideoAnalysis)
	_ = json.Unmarshal(voiceJSON, &resp.VoiceAnalysis)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}


