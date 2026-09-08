package main

import (
	"database/sql"
	"encoding/json"
	"log"
	"net/http"
	"strings"
	"time"
)

// ─────────────────────────────────────────────
// PHARMACY AUTH
// ─────────────────────────────────────────────

type PharmacySignupReq struct {
	Email     string `json:"email"`
	Password  string `json:"password"`
	ShopName  string `json:"shop_name"`
	LicenseNo string `json:"license_no"`
	Address   string `json:"address"`
	City      string `json:"city"`
	Phone     string `json:"phone"`
}

func PharmacySignup(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var req PharmacySignupReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if req.Email == "" || req.Password == "" || req.ShopName == "" {
		http.Error(w, "email, password, and shop_name are required", http.StatusBadRequest)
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

	_, err = tx.Exec(`
		INSERT INTO pharmacy_profiles (user_id, shop_name, license_no, address, city, phone)
		VALUES ($1, $2, $3, $4, $5, $6)`,
		userID, req.ShopName, req.LicenseNo, req.Address, req.City, req.Phone)
	if err != nil {
		http.Error(w, "failed to create pharmacy profile: "+err.Error(), http.StatusInternalServerError)
		return
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, "failed to commit transaction", http.StatusInternalServerError)
		return
	}

	token, err := GenerateToken(userID, "pharmacy")
	if err != nil {
		http.Error(w, "token generation failed", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{"token": token, "user_id": userID})
}

func PharmacyLogin(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}

	// 1. Look up user by email
	var userID, hash string
	err := DB.QueryRow("SELECT id, password_hash FROM users WHERE email = $1", req.Email).Scan(&userID, &hash)
	if err != nil {
		http.Error(w, "Invalid email or password", http.StatusUnauthorized)
		return
	}

	// 2. Verify password hash
	if !CheckPasswordHash(req.Password, hash) {
		http.Error(w, "Invalid email or password", http.StatusUnauthorized)
		return
	}

	// 3. Ensure pharmacy profile exists for user
	var shopName string
	err = DB.QueryRow("SELECT shop_name FROM pharmacy_profiles WHERE user_id = $1", userID).Scan(&shopName)
	if err != nil {
		shopName = strings.Title(strings.Split(req.Email, "@")[0]) + " Pharmacy"
		_, _ = DB.Exec(`
			INSERT INTO pharmacy_profiles (user_id, shop_name, license_no, address, city, phone)
			VALUES ($1, $2, 'DL-DEMO-2025', 'Central Market, Block B', 'New Delhi', '+91 9876543210')`,
			userID, shopName)
	}

	token, err := GenerateToken(userID, "pharmacy")
	if err != nil {
		http.Error(w, "token generation failed", http.StatusInternalServerError)
		return
	}

	if shopName == "" {
		shopName = "Medical Shop"
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{
		"token":     token,
		"user_id":   userID,
		"shop_name": shopName,
	})
}

func GetPharmacyProfile(w http.ResponseWriter, r *http.Request) {
	claims, ok := GetUserFromContext(r.Context())
	if !ok || claims.Role != "pharmacy" {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	var profile struct {
		ShopName  string `json:"shop_name"`
		LicenseNo string `json:"license_no"`
		Address   string `json:"address"`
		City      string `json:"city"`
		Phone     string `json:"phone"`
	}
	err := DB.QueryRow(`
		SELECT shop_name, license_no, address, city, phone
		FROM pharmacy_profiles WHERE user_id = $1`, claims.UserID).
		Scan(&profile.ShopName, &profile.LicenseNo, &profile.Address, &profile.City, &profile.Phone)
	if err != nil {
		http.Error(w, "profile not found", http.StatusNotFound)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(profile)
}

// ─────────────────────────────────────────────
// PATIENT PRESCRIPTIONS (for delivery pre-fill)
// ─────────────────────────────────────────────

func GetPatientPrescriptions(w http.ResponseWriter, r *http.Request) {
	// Accept patient_token from header or query param
	patientToken := r.URL.Query().Get("patient_token")
	if patientToken == "" {
		patientToken = r.Header.Get("X-Patient-Token")
	}
	if patientToken == "" {
		http.Error(w, "patient_token required", http.StatusBadRequest)
		return
	}

	// Get all histories for this patient
	histRows, err := DB.Query(`
		SELECT id, patient_name FROM histories WHERE patient_token = $1`, patientToken)
	if err != nil {
		http.Error(w, "failed to query histories: "+err.Error(), http.StatusInternalServerError)
		return
	}
	defer histRows.Close()

	type PrescItem struct {
		MedicineName       string `json:"medicine_name"`
		GenericName        string `json:"generic_name"`
		Strength           string `json:"strength"`
		Form               string `json:"form"`
		Dose               string `json:"dose"`
		Frequency          string `json:"frequency"`
		Duration           string `json:"duration"`
		TimingInstruction  string `json:"timing_instruction"`
		Notes              string `json:"notes"`
	}
	type Prescription struct {
		ID          string      `json:"id"`
		HistoryID   string      `json:"history_id"`
		PatientName string      `json:"patient_name"`
		Status      string      `json:"status"`
		CreatedAt   time.Time   `json:"created_at"`
		Items       []PrescItem `json:"items"`
	}

	var prescriptions []Prescription

	for histRows.Next() {
		var histID, patientName string
		if err := histRows.Scan(&histID, &patientName); err != nil {
			continue
		}

		pRows, err := DB.Query(`
			SELECT id, status, created_at FROM prescriptions
			WHERE health_history_id = $1 AND status = 'active'
			ORDER BY created_at DESC`, histID)
		if err != nil {
			continue
		}

		for pRows.Next() {
			var p Prescription
			p.HistoryID = histID
			p.PatientName = patientName
			if err := pRows.Scan(&p.ID, &p.Status, &p.CreatedAt); err != nil {
				continue
			}

			// Load items
			iRows, err := DB.Query(`
				SELECT medicine_name, COALESCE(generic_name,''), COALESCE(strength,''), COALESCE(form,''),
				       COALESCE(dose,''), COALESCE(frequency,''), COALESCE(duration,''),
				       COALESCE(timing_instruction,''), COALESCE(notes,'')
				FROM prescription_items WHERE prescription_id = $1`, p.ID)
			if err == nil {
				for iRows.Next() {
					var item PrescItem
					_ = iRows.Scan(&item.MedicineName, &item.GenericName, &item.Strength, &item.Form,
						&item.Dose, &item.Frequency, &item.Duration, &item.TimingInstruction, &item.Notes)
					p.Items = append(p.Items, item)
				}
				iRows.Close()
			}
			prescriptions = append(prescriptions, p)
		}
		pRows.Close()
	}

	if prescriptions == nil {
		prescriptions = []Prescription{}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(prescriptions)
}

// ─────────────────────────────────────────────
// MEDICINE ORDERS
// ─────────────────────────────────────────────

type OrderItem struct {
	MedicineName string `json:"medicine_name"`
	GenericName  string `json:"generic_name"`
	Strength     string `json:"strength"`
	Form         string `json:"form"`
	Dose         string `json:"dose"`
	Frequency    string `json:"frequency"`
	Quantity     int    `json:"quantity"`
	Notes        string `json:"notes"`
}

type CreateOrderReq struct {
	HistoryID       string      `json:"history_id"`
	PrescriptionID  string      `json:"prescription_id"`
	PatientName     string      `json:"patient_name"`
	DeliveryAddress string      `json:"delivery_address"`
	Phone           string      `json:"phone"`
	SupplyDays      int         `json:"supply_days"` // 15 or 30
	Items           []OrderItem `json:"items"`
}

func CreateMedicineOrder(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	// Verify patient token
	patientToken := r.URL.Query().Get("patient_token")
	if patientToken == "" {
		patientToken = r.Header.Get("X-Patient-Token")
	}
	if patientToken == "" {
		http.Error(w, "patient_token required", http.StatusUnauthorized)
		return
	}

	var req CreateOrderReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if req.SupplyDays != 15 && req.SupplyDays != 30 {
		req.SupplyDays = 30
	}

	// Verify the patient_token matches the history
	var exists bool
	_ = DB.QueryRow(`SELECT EXISTS(SELECT 1 FROM histories WHERE id = $1 AND patient_token = $2)`,
		req.HistoryID, patientToken).Scan(&exists)
	if !exists {
		http.Error(w, "access forbidden", http.StatusForbidden)
		return
	}

	// Serialize items snapshot
	itemsJSON, err := json.Marshal(req.Items)
	if err != nil {
		http.Error(w, "failed to serialize items", http.StatusInternalServerError)
		return
	}

	bidClosesAt := time.Now().Add(2 * time.Hour)

	var orderID string
	err = DB.QueryRow(`
		INSERT INTO medicine_orders
		  (health_history_id, prescription_id, patient_name, delivery_address, phone, supply_days, items_snapshot, bid_closes_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		RETURNING id`,
		req.HistoryID, req.PrescriptionID, req.PatientName, req.DeliveryAddress, req.Phone,
		req.SupplyDays, string(itemsJSON), bidClosesAt,
	).Scan(&orderID)
	if err != nil {
		http.Error(w, "failed to create order: "+err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]interface{}{
		"order_id":      orderID,
		"bid_closes_at": bidClosesAt,
	})
}

// resolveOrderIfExpired auto-awards the lowest bid when the 2h window has passed.
// Returns updated status.
func resolveOrderIfExpired(orderID string) {
	var status string
	var bidClosesAt time.Time
	err := DB.QueryRow(`SELECT status, bid_closes_at FROM medicine_orders WHERE id = $1`, orderID).
		Scan(&status, &bidClosesAt)
	if err != nil || status != "open" {
		return
	}
	if time.Now().Before(bidClosesAt) {
		return // Still within window
	}

	// Pick lowest total_cost bid
	var bidID string
	err = DB.QueryRow(`
		SELECT id FROM medicine_bids WHERE order_id = $1
		ORDER BY total_cost ASC, created_at ASC LIMIT 1`, orderID).Scan(&bidID)
	if err != nil {
		if err == sql.ErrNoRows {
			// No bids — mark as cancelled
			_, _ = DB.Exec(`UPDATE medicine_orders SET status = 'cancelled' WHERE id = $1`, orderID)
		}
		return
	}

	_, _ = DB.Exec(`
		UPDATE medicine_orders SET status = 'awarded', awarded_bid_id = $1 WHERE id = $2`,
		bidID, orderID)
	log.Printf("[Delivery] Order %s awarded to bid %s", orderID, bidID)
}

type MedicineOrderResp struct {
	ID                string      `json:"id"`
	HistoryID         string      `json:"history_id"`
	PrescriptionID    string      `json:"prescription_id"`
	PatientName       string      `json:"patient_name"`
	DeliveryAddress   string      `json:"delivery_address"`
	Phone             string      `json:"phone"`
	SupplyDays        int         `json:"supply_days"`
	Items             []OrderItem `json:"items"`
	Status            string      `json:"status"`
	AwardedBidID      *string     `json:"awarded_bid_id"`
	BidClosesAt       time.Time   `json:"bid_closes_at"`
	CreatedAt         time.Time   `json:"created_at"`
	LowestBid         *float64    `json:"lowest_bid"`
	BidCount          int         `json:"bid_count"`
	WinnerShopName    *string     `json:"winner_shop_name"`
	WinnerShopPhone   *string     `json:"winner_shop_phone"`
	WinnerShopAddress *string     `json:"winner_shop_address"`
	WinnerShopCity    *string     `json:"winner_shop_city"`
	WinnerShopLicense *string     `json:"winner_shop_license"`
	WinnerPrice       *float64    `json:"winner_price"`
}

func scanOrder(rows interface {
	Scan(dest ...interface{}) error
}) (*MedicineOrderResp, error) {
	var o MedicineOrderResp
	var itemsJSON string
	var awardedBidID sql.NullString
	err := rows.Scan(
		&o.ID, &o.HistoryID, &o.PrescriptionID, &o.PatientName,
		&o.DeliveryAddress, &o.Phone, &o.SupplyDays,
		&itemsJSON, &o.Status, &awardedBidID, &o.BidClosesAt, &o.CreatedAt,
	)
	if err != nil {
		return nil, err
	}
	if awardedBidID.Valid {
		o.AwardedBidID = &awardedBidID.String
	}
	_ = json.Unmarshal([]byte(itemsJSON), &o.Items)
	if o.Items == nil {
		o.Items = []OrderItem{}
	}
	return &o, nil
}

func enrichOrder(o *MedicineOrderResp) {
	// First resolve if expired
	resolveOrderIfExpired(o.ID)

	// Re-fetch status & awarded_bid_id in case it auto-resolved
	_ = DB.QueryRow(`SELECT status, awarded_bid_id FROM medicine_orders WHERE id = $1`, o.ID).Scan(&o.Status, &o.AwardedBidID)

	// Count bids + lowest bid
	_ = DB.QueryRow(`SELECT COUNT(*), MIN(total_cost) FROM medicine_bids WHERE order_id = $1`, o.ID).
		Scan(&o.BidCount, &o.LowestBid)

	// Winner shop details if awarded
	if o.AwardedBidID != nil {
		var shopName, phone, address, city, licenseNo string
		var totalCost float64
		err := DB.QueryRow(`
			SELECT pp.shop_name, pp.phone, pp.address, pp.city, pp.license_no, mb.total_cost
			FROM medicine_bids mb
			JOIN pharmacy_profiles pp ON pp.user_id = mb.pharmacy_id
			WHERE mb.id = $1`, *o.AwardedBidID).Scan(&shopName, &phone, &address, &city, &licenseNo, &totalCost)
		if err == nil {
			o.WinnerShopName = &shopName
			o.WinnerShopPhone = &phone
			o.WinnerShopAddress = &address
			o.WinnerShopCity = &city
			o.WinnerShopLicense = &licenseNo
			o.WinnerPrice = &totalCost
		}
	}
}

func ListMedicineOrders(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	// Check who is requesting: pharmacy (JWT) or patient (patient_token)
	patientToken := r.URL.Query().Get("patient_token")
	if patientToken == "" {
		patientToken = r.Header.Get("X-Patient-Token")
	}

	claims, isPharmacy := GetUserFromContext(r.Context())
	_ = isPharmacy

	var orders []*MedicineOrderResp

	if patientToken != "" {
		// Patient listing their own orders
		rows, err := DB.Query(`
			SELECT mo.id, mo.health_history_id, mo.prescription_id, mo.patient_name,
			       mo.delivery_address, mo.phone, mo.supply_days, mo.items_snapshot,
			       mo.status, mo.awarded_bid_id, mo.bid_closes_at, mo.created_at
			FROM medicine_orders mo
			JOIN histories h ON h.id = mo.health_history_id
			WHERE h.patient_token = $1
			ORDER BY mo.created_at DESC`, patientToken)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		defer rows.Close()
		for rows.Next() {
			o, err := scanOrder(rows)
			if err != nil {
				continue
			}
			resolveOrderIfExpired(o.ID)
			// Re-read status after resolution
			_ = DB.QueryRow(`SELECT status, awarded_bid_id FROM medicine_orders WHERE id = $1`, o.ID).
				Scan(&o.Status, &o.AwardedBidID)
			enrichOrder(o)
			orders = append(orders, o)
		}
	} else if claims != nil && claims.Role == "pharmacy" {
		// Pharmacy listing: open orders they haven't bid on + orders they've bid on
		rows, err := DB.Query(`
			SELECT mo.id, mo.health_history_id, mo.prescription_id, mo.patient_name,
			       mo.delivery_address, mo.phone, mo.supply_days, mo.items_snapshot,
			       mo.status, mo.awarded_bid_id, mo.bid_closes_at, mo.created_at
			FROM medicine_orders mo
			WHERE mo.status = 'open' OR EXISTS (
				SELECT 1 FROM medicine_bids mb WHERE mb.order_id = mo.id AND mb.pharmacy_id = $1
			)
			ORDER BY mo.bid_closes_at ASC`, claims.UserID)
		if err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		defer rows.Close()
		for rows.Next() {
			o, err := scanOrder(rows)
			if err != nil {
				continue
			}
			resolveOrderIfExpired(o.ID)
			_ = DB.QueryRow(`SELECT status, awarded_bid_id FROM medicine_orders WHERE id = $1`, o.ID).
				Scan(&o.Status, &o.AwardedBidID)
			enrichOrder(o)
			orders = append(orders, o)
		}
	} else {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	if orders == nil {
		orders = []*MedicineOrderResp{}
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(orders)
}

func GetMedicineOrder(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	// Extract order ID from path: /api/medicine-orders/{id}
	parts := splitPath(r.URL.Path)
	if len(parts) < 4 {
		http.Error(w, "missing order id", http.StatusBadRequest)
		return
	}
	orderID := parts[3]

	resolveOrderIfExpired(orderID)

	row := DB.QueryRow(`
		SELECT id, health_history_id, prescription_id, patient_name,
		       delivery_address, phone, supply_days, items_snapshot,
		       status, awarded_bid_id, bid_closes_at, created_at
		FROM medicine_orders WHERE id = $1`, orderID)

	o, err := scanOrder(row)
	if err != nil {
		http.Error(w, "order not found", http.StatusNotFound)
		return
	}
	enrichOrder(o)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(o)
}

// ─────────────────────────────────────────────
// BIDS
// ─────────────────────────────────────────────

type PlaceBidReq struct {
	MedicineCost float64 `json:"medicine_cost"`
	DeliveryCost float64 `json:"delivery_cost"`
	Notes        string  `json:"notes"`
}

func PlaceBid(w http.ResponseWriter, r *http.Request, orderID string) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	claims, ok := GetUserFromContext(r.Context())
	if !ok || claims.Role != "pharmacy" {
		http.Error(w, "unauthorized — pharmacy login required", http.StatusUnauthorized)
		return
	}

	var req PlaceBidReq
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if req.MedicineCost < 0 || req.DeliveryCost < 0 {
		http.Error(w, "costs must be non-negative", http.StatusBadRequest)
		return
	}

	// Verify order is open and within bid window
	var status string
	var bidClosesAt time.Time
	err := DB.QueryRow(`SELECT status, bid_closes_at FROM medicine_orders WHERE id = $1`, orderID).
		Scan(&status, &bidClosesAt)
	if err != nil {
		http.Error(w, "order not found", http.StatusNotFound)
		return
	}
	if status != "open" {
		http.Error(w, "order is no longer accepting bids (status: "+status+")", http.StatusConflict)
		return
	}
	if time.Now().After(bidClosesAt) {
		// Trigger resolution and reject bid
		resolveOrderIfExpired(orderID)
		http.Error(w, "bidding window has closed for this order", http.StatusConflict)
		return
	}

	// Get pharmacy shop name
	var shopName string
	_ = DB.QueryRow(`SELECT shop_name FROM pharmacy_profiles WHERE user_id = $1`, claims.UserID).Scan(&shopName)

	totalCost := req.MedicineCost + req.DeliveryCost

	var bidID string
	err = DB.QueryRow(`
		INSERT INTO medicine_bids (order_id, pharmacy_id, shop_name, medicine_cost, delivery_cost, total_cost, notes)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		ON CONFLICT (order_id, pharmacy_id) DO UPDATE
		  SET medicine_cost = $4, delivery_cost = $5, total_cost = $6, notes = $7, shop_name = $3
		RETURNING id`,
		orderID, claims.UserID, shopName, req.MedicineCost, req.DeliveryCost, totalCost, req.Notes,
	).Scan(&bidID)
	if err != nil {
		http.Error(w, "failed to place bid: "+err.Error(), http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(map[string]interface{}{
		"bid_id":     bidID,
		"total_cost": totalCost,
	})
}

type BidResp struct {
	ID           string    `json:"id"`
	PharmacyID   string    `json:"pharmacy_id"`
	ShopName     string    `json:"shop_name"`
	MedicineCost float64   `json:"medicine_cost"`
	DeliveryCost float64   `json:"delivery_cost"`
	TotalCost    float64   `json:"total_cost"`
	Notes        string    `json:"notes"`
	CreatedAt    time.Time `json:"created_at"`
	IsWinner     bool      `json:"is_winner"`
	IsMyBid      bool      `json:"is_my_bid"` // true for pharmacy that placed it
}

func GetOrderBids(w http.ResponseWriter, r *http.Request, orderID string) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	resolveOrderIfExpired(orderID)

	// Get awarded bid id
	var awardedBidID sql.NullString
	_ = DB.QueryRow(`SELECT awarded_bid_id FROM medicine_orders WHERE id = $1`, orderID).Scan(&awardedBidID)

	// Who is asking?
	claims, _ := GetUserFromContext(r.Context())

	rows, err := DB.Query(`
		SELECT id, pharmacy_id, shop_name, medicine_cost, delivery_cost, total_cost,
		       COALESCE(notes,''), created_at
		FROM medicine_bids WHERE order_id = $1
		ORDER BY total_cost ASC`, orderID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	var bids []BidResp
	for rows.Next() {
		var b BidResp
		if err := rows.Scan(&b.ID, &b.PharmacyID, &b.ShopName,
			&b.MedicineCost, &b.DeliveryCost, &b.TotalCost, &b.Notes, &b.CreatedAt); err != nil {
			continue
		}
		if awardedBidID.Valid && b.ID == awardedBidID.String {
			b.IsWinner = true
		}
		if claims != nil && b.PharmacyID == claims.UserID {
			b.IsMyBid = true
		}
		bids = append(bids, b)
	}
	if bids == nil {
		bids = []BidResp{}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(bids)
}

// ─────────────────────────────────────────────
// HTTP DISPATCH for /api/medicine-orders/...
// ─────────────────────────────────────────────

func HandleMedicineOrdersSubroutes(w http.ResponseWriter, r *http.Request) {
	// Path: /api/medicine-orders/{id}/bid  or  /api/medicine-orders/{id}/bids
	parts := splitPath(r.URL.Path)
	// parts[0]="" [1]="api" [2]="medicine-orders" [3]=id [4]=subroute

	if len(parts) < 4 {
		http.Error(w, "invalid path", http.StatusBadRequest)
		return
	}
	orderID := parts[3]

	if len(parts) == 4 {
		// GET /api/medicine-orders/{id}
		rWithAuth := tryParseAuth(r)
		GetMedicineOrder(w, rWithAuth)
		return
	}

	subroute := parts[4]
	rWithAuth := tryParseAuth(r)
	switch strings.ToLower(subroute) {
	case "bid":
		PlaceBid(w, rWithAuth, orderID)
	case "bids":
		GetOrderBids(w, rWithAuth, orderID)
	default:
		http.Error(w, "unknown subroute", http.StatusNotFound)
	}
}
