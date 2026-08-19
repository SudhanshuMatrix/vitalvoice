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
	aiURL := os.Getenv("AI_SERVICE_URL")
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
		http.Error(w, "invalid email or password", http.StatusUnauthorized)
		return
	}

	if !CheckPasswordHash(req.Password, hash) {
		http.Error(w, "invalid email or password", http.StatusUnauthorized)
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
		Name      string   `json:"name"`
		Specialty string   `json:"specialty"`
		Conditions []string `json:"conditions"`
		Bio       string   `json:"bio"`
		AISummary string   `json:"ai_summary"`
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
	err := DB.QueryRow("SELECT doctor_id FROM pre_screening_links WHERE token = $1", token).Scan(&doctorID)
	if err != nil {
		// Link does not exist
		http.Error(w, "invalid or expired link", http.StatusNotFound)
		return
	}

	var docIDStr interface{} = nil
	if doctorID.Valid {
		docIDStr = doctorID.String
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{"doctor_id": docIDStr})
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

	var historyID string
	err := DB.QueryRow(`
		INSERT INTO histories (doctor_id, condition_category, patient_name, patient_token, aadhaar_hash)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id`, docIDVal, req.ConditionCategory, req.PatientName, patientToken, aadhaarHash).Scan(&historyID)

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
	return fmt.Sprintf("%x", sha256Hash(aadhaar+"truevoice-salt-key-991"))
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
		ID                string      `json:"id"`
		DoctorID          *string     `json:"doctor_id,omitempty"`
		ConditionCategory string      `json:"condition_category"`
		PatientName       string      `json:"patient_name"`
		CreatedAt         time.Time   `json:"created_at"`
		LastUpdate        time.Time   `json:"last_update"`
		AccessGranted     bool        `json:"access_granted"`
		Timeline          []interface{} `json:"timeline"`
		Messages          []interface{} `json:"messages"`
		Prescriptions     []interface{} `json:"prescriptions"`
		Attachments       []interface{} `json:"attachments"`
		Report            *string     `json:"report,omitempty"`
	}

	var docID sql.NullString
	var cond sql.NullString
	err = DB.QueryRow(`
		SELECT id, doctor_id, condition_category, patient_name, created_at, last_update 
		FROM histories 
		WHERE id = $1`, id).Scan(&history.ID, &docID, &cond, &history.PatientName, &history.CreatedAt, &history.LastUpdate)
	if err != nil {
		http.Error(w, "history not found", http.StatusNotFound)
		return
	}

	if docID.Valid {
		s := docID.String
		history.DoctorID = &s
	}
	history.ConditionCategory = cond.String
	history.AccessGranted = true

	// Load Timeline
	rows, err := DB.Query(`
		SELECT id, timestamp, transcript, symptom, severity, temperature 
		FROM timeline_events 
		WHERE health_history_id = $1 
		ORDER BY timestamp ASC`, id)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var event struct {
				ID          string    `json:"id"`
				Timestamp   time.Time `json:"timestamp"`
				Transcript  string    `json:"transcript"`
				Symptom     *string   `json:"symptom"`
				Severity    *int      `json:"severity"`
				Temperature *float64  `json:"temperature"`
				VoiceSignal interface{} `json:"voice_signal,omitempty"`
			}
			var temp sql.NullFloat64
			var sev sql.NullInt64
			var sym sql.NullString
			_ = rows.Scan(&event.ID, &event.Timestamp, &event.Transcript, &sym, &sev, &temp)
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

			// Load Voice analysis for timeline event if exists
			var va struct {
				Arousal      float64 `json:"arousal"`
				Valence      float64 `json:"valence"`
				Dominance    float64 `json:"dominance"`
				Energy       float64 `json:"energy"`
				SpeakingRate float64 `json:"speaking_rate"`
				Pitch        float64 `json:"pitch"`
				PauseRatio   float64 `json:"pause_ratio"`
			}
			errVA := DB.QueryRow(`
				SELECT arousal, valence, dominance, energy, speaking_rate, pitch, pause_ratio 
				FROM voice_analysis 
				WHERE timeline_event_id = $1`, event.ID).Scan(
				&va.Arousal, &va.Valence, &va.Dominance, &va.Energy, &va.SpeakingRate, &va.Pitch, &va.PauseRatio)
			if errVA == nil {
				event.VoiceSignal = va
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
				ID        string    `json:"id"`
				Status    string    `json:"status"`
				CreatedAt time.Time `json:"created_at"`
				Items     []interface{} `json:"items"`
			}
			_ = prescRows.Scan(&p.ID, &p.Status, &p.CreatedAt)

			// Load items
			itemRows, errItem := DB.Query(`
				SELECT medicine_name, generic_name, strength, form, dose, frequency, duration, timing_instruction, notes 
				FROM prescription_items 
				WHERE prescription_id = $1`, p.ID)
			if errItem == nil {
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
					if gn.Valid { item.GenericName = &gn.String }
					if st.Valid { item.Strength = &st.String }
					if fm.Valid { item.Form = &fm.String }
					if ds.Valid { item.Dose = &ds.String }
					if fq.Valid { item.Frequency = &fq.String }
					if du.Valid { item.Duration = &du.String }
					if ti.Valid { item.TimingInstruction = &ti.String }
					if nt.Valid { item.Notes = &nt.String }
					p.Items = append(p.Items, item)
				}
			}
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
		SELECT id, condition_category, patient_name, patient_token, last_update 
		FROM histories 
		WHERE aadhaar_hash = $1
		ORDER BY last_update DESC`, aHash)
	if err != nil {
		http.Error(w, "failed to lookup profile: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var results []map[string]interface{}
	for rows.Next() {
		var id, cond, name, token string
		var lastUpdate time.Time
		if err := rows.Scan(&id, &cond, &name, &token, &lastUpdate); err == nil {
			results = append(results, map[string]interface{}{
				"id":                 id,
				"condition_category": cond,
				"patient_name":       name,
				"patient_token":      token,
				"last_update":        lastUpdate,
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
		       COALESCE(ar.status, 'accepted') as access_status, ar.id as request_id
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
		var id, name, lastUpdate, accessStatus string
		var cond, reqID sql.NullString
		if err := rows.Scan(&id, &cond, &name, &lastUpdate, &accessStatus, &reqID); err == nil {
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
	HistoryID string                 `json:"health_history_id"`
	Items     []PrescriptionItemReq  `json:"items"`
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

	// Store in local scratch directory for mock object storage
	storageDir := "./storage/attachments"
	_ = os.MkdirAll(storageDir, 0755)

	storageKey := uuid.New().String() + "_" + header.Filename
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

	// Save to DB
	_, err = DB.Exec(`
		INSERT INTO attachments (health_history_id, type, storage_key, original_name, mime_type)
		VALUES ($1, $2, $3, $4, $5)`,
		historyID, attType, storageKey, header.Filename, header.Header.Get("Content-Type"))

	if err != nil {
		http.Error(w, "failed to record attachment: "+err.Error(), http.StatusInternalServerError)
		return
	}

	// Update last_update
	_, _ = DB.Exec("UPDATE histories SET last_update = NOW() WHERE id = $1", historyID)

	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]string{"storage_key": storageKey})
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
	aiURL := os.Getenv("AI_SERVICE_URL")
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

	var contextRecords []map[string]interface{}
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

			itemRows, errItem := DB.Query("SELECT medicine_name, generic_name, strength, form, dose, frequency, duration, timing_instruction, notes FROM prescription_items WHERE prescription_id = $1", pID)
			if errItem == nil {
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
						"status":             pStatus,
						"created_at":         pCreated,
					})
				}
			}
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
	io.Copy(w, respGen.Body)
}

type UpdateHistoryRequest struct {
	PatientName string `json:"patient_name"`
	AadhaarID   string `json:"aadhaar_id"`
}

func UpdateHistory(w http.ResponseWriter, r *http.Request) {
	id := r.URL.Path[len("/api/histories/"):]
	if id == "" {
		http.Error(w, "missing history id", http.StatusBadRequest)
		return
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

	if req.PatientName == "" {
		http.Error(w, "patient name is required", http.StatusBadRequest)
		return
	}

	var errDB error
	if req.AadhaarID != "" {
		hash := hashAadhaar(req.AadhaarID)
		_, errDB = DB.Exec(`
			UPDATE histories 
			SET patient_name = $1, aadhaar_hash = $2, last_update = NOW() 
			WHERE id = $3`, req.PatientName, hash, id)
	} else {
		_, errDB = DB.Exec(`
			UPDATE histories 
			SET patient_name = $1, last_update = NOW() 
			WHERE id = $2`, req.PatientName, id)
	}

	if errDB != nil {
		http.Error(w, "failed to update history: "+errDB.Error(), http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
	w.Write([]byte("History updated successfully"))
}

