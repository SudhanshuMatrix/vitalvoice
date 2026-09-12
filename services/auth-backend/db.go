package main

import (
	"database/sql"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	_ "github.com/lib/pq"
)

var DB *sql.DB

func InitDB() error {
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://postgres:postgres@localhost:5432/vitalvoice?sslmode=disable"
		log.Printf("DATABASE_URL not set. Defaulting to %s", dbURL)
	}

	// Auto-detect and strip "-pooler." from Neon database URLs to avoid PgBouncer transaction-pooling errors
	if strings.Contains(dbURL, "-pooler.") {
		dbURL = strings.Replace(dbURL, "-pooler.", ".", 1)
		log.Println("[DATABASE] Automatically stripped '-pooler' from Neon DATABASE_URL to establish direct connection and avoid PgBouncer errors.")
	}

	var err error
	DB, err = sql.Open("postgres", dbURL)
	if err != nil {
		return fmt.Errorf("failed to open database: %w", err)
	}

	// Limit connection pool to avoid exceeding database limits (especially Neon serverless)
	DB.SetMaxOpenConns(25)
	DB.SetMaxIdleConns(10)
	DB.SetConnMaxLifetime(5 * time.Minute)

	if err = DB.Ping(); err != nil {
		return fmt.Errorf("failed to ping database: %w", err)
	}

	log.Println("Database connection established successfully")

	if err := runMigrations(); err != nil {
		return fmt.Errorf("failed to run migrations: %w", err)
	}

	// Auto-seed team members doctor profiles and patients on startup
	if err := SeedTeamMembers(DB); err != nil {
		log.Printf("Warning: Failed to seed team members: %v", err)
	}

	return nil
}

func runMigrations() error {
	// Enable extensions first
	_, err := DB.Exec(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`)
	if err != nil {
		log.Printf("Warning: uuid-ossp extension enable failed: %v", err)
	}
	_, err = DB.Exec(`CREATE EXTENSION IF NOT EXISTS vector;`)
	if err != nil {
		log.Printf("Warning: pgvector extension enable failed: %v", err)
	}

	queries := []string{
		`CREATE TABLE IF NOT EXISTS users (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			email VARCHAR(255) UNIQUE NOT NULL,
			password_hash VARCHAR(255) NOT NULL,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS doctor_profiles (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			name VARCHAR(255) NOT NULL,
			specialty VARCHAR(255) NOT NULL,
			conditions TEXT[] NOT NULL,
			bio TEXT NOT NULL,
			ai_summary TEXT NOT NULL,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS pre_screening_links (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			doctor_id UUID REFERENCES users(id) ON DELETE SET NULL,
			token VARCHAR(255) UNIQUE NOT NULL,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS histories (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			doctor_id UUID REFERENCES users(id) ON DELETE SET NULL,
			condition_category VARCHAR(255),
			patient_name VARCHAR(255) NOT NULL,
			patient_token VARCHAR(255) UNIQUE NOT NULL,
			aadhaar_hash VARCHAR(255),
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
			last_update TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS access_requests (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			health_history_id UUID NOT NULL REFERENCES histories(id) ON DELETE CASCADE,
			doctor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			status VARCHAR(50) NOT NULL DEFAULT 'pending',
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
			responded_at TIMESTAMPTZ
		);`,

		`CREATE TABLE IF NOT EXISTS timeline_events (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			health_history_id UUID NOT NULL REFERENCES histories(id) ON DELETE CASCADE,
			timestamp TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
			transcript TEXT NOT NULL,
			symptom VARCHAR(255),
			severity INT,
			temperature NUMERIC(5, 2),
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS voice_analysis (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			timeline_event_id UUID NOT NULL REFERENCES timeline_events(id) ON DELETE CASCADE,
			arousal NUMERIC(4,3) NOT NULL,
			valence NUMERIC(4,3) NOT NULL,
			dominance NUMERIC(4,3) NOT NULL,
			energy NUMERIC(4,3) NOT NULL,
			speaking_rate NUMERIC(5,2) NOT NULL,
			pitch NUMERIC(6,2) NOT NULL,
			pause_ratio NUMERIC(4,3) NOT NULL,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS conversation_messages (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			health_history_id UUID NOT NULL REFERENCES histories(id) ON DELETE CASCADE,
			role VARCHAR(50) NOT NULL,
			content TEXT NOT NULL,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS medicines (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			name VARCHAR(255) NOT NULL,
			generic_name VARCHAR(255) NOT NULL,
			strength VARCHAR(50) NOT NULL,
			form VARCHAR(50) NOT NULL,
			brand_name VARCHAR(255) NOT NULL,
			estimated_price NUMERIC(10,2) NOT NULL,
			generic_equivalent_id UUID REFERENCES medicines(id),
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS prescriptions (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			health_history_id UUID NOT NULL REFERENCES histories(id) ON DELETE CASCADE,
			doctor_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			status VARCHAR(50) NOT NULL DEFAULT 'active',
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
			updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS prescription_items (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			prescription_id UUID NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
			medicine_name VARCHAR(255) NOT NULL,
			generic_name VARCHAR(255),
			strength VARCHAR(50),
			form VARCHAR(50),
			dose VARCHAR(100),
			frequency VARCHAR(100),
			duration VARCHAR(50),
			timing_instruction VARCHAR(255),
			notes TEXT,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS reports (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			health_history_id UUID NOT NULL REFERENCES histories(id) ON DELETE CASCADE,
			content TEXT NOT NULL,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS attachments (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			health_history_id UUID NOT NULL REFERENCES histories(id) ON DELETE CASCADE,
			type VARCHAR(50) NOT NULL,
			storage_key VARCHAR(255) NOT NULL,
			original_name VARCHAR(255) NOT NULL,
			mime_type VARCHAR(100) NOT NULL,
			thumbnail_key VARCHAR(255),
			uploaded_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
			metadata_json JSONB
		);`,

		`CREATE TABLE IF NOT EXISTS embeddings (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			health_history_id UUID NOT NULL REFERENCES histories(id) ON DELETE CASCADE,
			source_type VARCHAR(50) NOT NULL,
			source_id UUID NOT NULL,
			vector vector(384) NOT NULL,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE INDEX IF NOT EXISTS idx_embeddings_history ON embeddings(health_history_id);`,
		`CREATE INDEX IF NOT EXISTS idx_access_requests_doctor_history ON access_requests(doctor_id, health_history_id);`,
		`CREATE INDEX IF NOT EXISTS idx_histories_aadhaar ON histories(aadhaar_hash);`,
		`CREATE INDEX IF NOT EXISTS idx_prescriptions_history ON prescriptions(health_history_id);`,
		`CREATE INDEX IF NOT EXISTS idx_attachments_history ON attachments(health_history_id);`,
		`ALTER TABLE histories ADD COLUMN IF NOT EXISTS active_call_room_id VARCHAR(50);`,
		`ALTER TABLE histories ADD COLUMN IF NOT EXISTS aadhaar_id VARCHAR(20);`,
		`ALTER TABLE histories ADD COLUMN IF NOT EXISTS triage_level VARCHAR(20) DEFAULT 'GREEN';`,
		`CREATE TABLE IF NOT EXISTS ambulance_calls (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			health_history_id UUID NOT NULL REFERENCES histories(id) ON DELETE CASCADE,
			patient_name VARCHAR(255) NOT NULL,
			doctor_id UUID REFERENCES users(id) ON DELETE SET NULL,
			location TEXT,
			contact_number VARCHAR(50),
			status VARCHAR(50) DEFAULT 'dispatched',
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,
		`CREATE INDEX IF NOT EXISTS idx_ambulance_calls_history ON ambulance_calls(health_history_id);`,

		// --- Medicine Home Delivery / Pharmacy Portal ---
		`CREATE TABLE IF NOT EXISTS pharmacy_profiles (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			shop_name VARCHAR(255) NOT NULL,
			license_no VARCHAR(100) NOT NULL,
			address TEXT NOT NULL,
			city VARCHAR(100) NOT NULL,
			phone VARCHAR(20) NOT NULL,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS medicine_orders (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			health_history_id UUID NOT NULL REFERENCES histories(id) ON DELETE CASCADE,
			prescription_id UUID NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
			patient_name VARCHAR(255) NOT NULL,
			delivery_address TEXT NOT NULL,
			phone VARCHAR(20) NOT NULL,
			supply_days INT NOT NULL DEFAULT 30,
			items_snapshot JSONB NOT NULL DEFAULT '[]',
			status VARCHAR(50) NOT NULL DEFAULT 'open',
			awarded_bid_id UUID,
			bid_closes_at TIMESTAMPTZ NOT NULL,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,

		`CREATE TABLE IF NOT EXISTS medicine_bids (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			order_id UUID NOT NULL REFERENCES medicine_orders(id) ON DELETE CASCADE,
			pharmacy_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			shop_name VARCHAR(255) NOT NULL DEFAULT '',
			medicine_cost NUMERIC(10,2) NOT NULL,
			delivery_cost NUMERIC(10,2) NOT NULL,
			total_cost NUMERIC(10,2) NOT NULL,
			notes TEXT,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
			UNIQUE(order_id, pharmacy_id)
		);`,

		`CREATE INDEX IF NOT EXISTS idx_medicine_orders_history ON medicine_orders(health_history_id);`,
		`CREATE INDEX IF NOT EXISTS idx_medicine_orders_status ON medicine_orders(status);`,
		`CREATE INDEX IF NOT EXISTS idx_medicine_bids_order ON medicine_bids(order_id);`,
		`CREATE INDEX IF NOT EXISTS idx_medicine_bids_pharmacy ON medicine_bids(pharmacy_id);`,
		`ALTER TABLE medicine_orders ADD COLUMN IF NOT EXISTS awarded_bid_id UUID;`,

		`CREATE TABLE IF NOT EXISTS consultation_analyses (
			id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
			consultation_id VARCHAR(255) NOT NULL,
			health_history_id UUID REFERENCES histories(id) ON DELETE CASCADE,
			doctor_id UUID REFERENCES users(id) ON DELETE SET NULL,
			overall_status VARCHAR(50) NOT NULL,
			summary TEXT NOT NULL,
			voice_analysis JSONB NOT NULL,
			video_analysis JSONB NOT NULL,
			recommendation TEXT NOT NULL,
			created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
		);`,
		`CREATE INDEX IF NOT EXISTS idx_consultation_analyses_consultation ON consultation_analyses(consultation_id);`,
		`CREATE INDEX IF NOT EXISTS idx_consultation_analyses_history ON consultation_analyses(health_history_id);`,
	}

	for _, query := range queries {
		if _, err := DB.Exec(query); err != nil {
			return fmt.Errorf("migration query failed (%s): %w", query, err)
		}
	}

	// Seed some default Indian medicines if empty
	var count int
	err = DB.QueryRow("SELECT COUNT(*) FROM medicines").Scan(&count)
	if err == nil && count == 0 {
		seedMedicines()
	}

	return nil
}

func seedMedicines() {
	meds := []struct {
		name         string
		generic      string
		strength     string
		form         string
		brand        string
		price        float64
	}{
		{"Calpol 500mg", "Paracetamol", "500mg", "Tablet", "GSK", 15.50},
		{"Dolo 650mg", "Paracetamol", "650mg", "Tablet", "Micro Labs", 30.00},
		{"Generic Paracetamol 500mg", "Paracetamol", "500mg", "Tablet", "Jan Aushadhi", 4.50},
		{"Generic Paracetamol 650mg", "Paracetamol", "650mg", "Tablet", "Jan Aushadhi", 6.00},
		{"Amoxil 250mg", "Amoxicillin", "250mg", "Capsule", "GSK", 75.00},
		{"Generic Amoxicillin 250mg", "Amoxicillin", "250mg", "Capsule", "Jan Aushadhi", 18.00},
		{"Pantocid 40mg", "Pantoprazole", "40mg", "Tablet", "Sun Pharma", 120.00},
		{"Generic Pantoprazole 40mg", "Pantoprazole", "40mg", "Tablet", "Jan Aushadhi", 22.00},
		{"Loprin 75mg", "Aspirin", "75mg", "Tablet", "Unichem", 10.00},
		{"Generic Aspirin 75mg", "Aspirin", "75mg", "Tablet", "Jan Aushadhi", 3.00},
	}

	for _, med := range meds {
		// Insert brand first
		var brandID string
		err := DB.QueryRow(`
			INSERT INTO medicines (name, generic_name, strength, form, brand_name, estimated_price)
			VALUES ($1, $2, $3, $4, $5, $6)
			RETURNING id`,
			med.name, med.generic, med.strength, med.form, med.brand, med.price,
		).Scan(&brandID)

		if err != nil {
			log.Printf("Failed to seed medicine %s: %v", med.name, err)
			continue
		}

		// If it's a branded medicine, seed the generic equivalent too
		if med.brand != "Jan Aushadhi" {
			var genEquivalentName string
			var genPrice float64
			for _, m := range meds {
				if m.generic == med.generic && m.brand == "Jan Aushadhi" && m.strength == med.strength {
					genEquivalentName = m.name
					genPrice = m.price
					break
				}
			}

			if genEquivalentName != "" {
				var genID string
				// Check if already seeded
				err = DB.QueryRow("SELECT id FROM medicines WHERE name = $1", genEquivalentName).Scan(&genID)
				if err != nil {
					// Seed generic equivalent
					err = DB.QueryRow(`
						INSERT INTO medicines (name, generic_name, strength, form, brand_name, estimated_price)
						VALUES ($1, $2, $3, $4, $5, $6)
						RETURNING id`,
						genEquivalentName, med.generic, med.strength, med.form, "Jan Aushadhi", genPrice,
					).Scan(&genID)
				}

				if err == nil {
					// Update brand with generic equivalent reference
					_, _ = DB.Exec("UPDATE medicines SET generic_equivalent_id = $1 WHERE id = $2", genID, brandID)
				}
			}
		}
	}
	log.Println("Seeded medicines catalog.")
}

// CleanDBData deletes all data from tables while preserving structural integrity
func CleanDBData() error {
	tables := []string{
		"medicine_bids",
		"medicine_orders",
		"pharmacy_profiles",
		"medicines",
		"access_requests",
		"embeddings",
		"reports",
		"attachments",
		"prescription_items",
		"prescriptions",
		"conversation_messages",
		"timeline_events",
		"histories",
		"doctor_profiles",
		"users",
	}

	for _, table := range tables {
		log.Printf("[DB CLEAN] Truncating table: %s...", table)
		_, err := DB.Exec(fmt.Sprintf("TRUNCATE TABLE %s CASCADE;", table))
		if err != nil {
			return fmt.Errorf("failed to truncate table %s: %w", table, err)
		}
	}
	return nil
}
