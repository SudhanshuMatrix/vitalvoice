package main

import (
	"database/sql"
	"fmt"
	"log"
	"strings"

	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

type TeamDocInfo struct {
	Email             string
	Password          string
	Name              string
	Specialty         string
	Conditions        []string
	Bio               string
	AISummary         string
	PatientName       string
	ConditionCategory string
	Report            string
	Transcript        string
	Symptom           string
	Severity          int
	Temperature       float64
	Arousal           float64
	Valence           float64
	Dominance         float64
	Energy            float64
	SpeakingRate      float64
	Pitch             float64
	PauseRatio        float64
	Chat              []struct{ Role, Content string }
}

func SeedTeamMembers(db *sql.DB) error {
	hashedPassword, err := bcrypt.GenerateFromPassword([]byte("password123"), bcrypt.DefaultCost)
	if err != nil {
		return fmt.Errorf("hashing failed: %w", err)
	}
	passHash := string(hashedPassword)

	// Clear pharmacy tables, prescriptions, prescription items, medicines, and all history data during seeding
	_, err = db.Exec(`
		TRUNCATE TABLE 
			medicine_bids, 
			medicine_orders, 
			pharmacy_profiles, 
			medicines, 
			prescription_items, 
			prescriptions, 
			access_requests, 
			embeddings, 
			reports, 
			attachments, 
			conversation_messages, 
			voice_analysis, 
			timeline_events, 
			histories 
		CASCADE;
	`)
	if err != nil {
		log.Printf("[Auto-Seed] Warning: Failed to clear database tables: %v", err)
	} else {
		log.Println("[Auto-Seed] Cleared pharmacy, medicine, prescription, and history tables.")
	}

	// Re-seed standard medicine catalog
	seedMedicines()

	docs := []TeamDocInfo{
		{
			Email:             "doc@truevoice.com",
			Password:          "password123",
			Name:              "Dr. TrueVoice",
			Specialty:         "General Medicine & Telehealth",
			Conditions:        []string{"General Consultation", "Fever", "Hypertension", "Respiratory Care"},
			Bio:               "Lead Clinician at TrueVoice specializing in general practice, remote patient monitoring, and AI-assisted clinical decision support.",
			AISummary:         "Dr. TrueVoice is the primary clinician for TrueVoice, managing virtual patient consultations and emergency triage pathways.",
			PatientName:       "विक्रम शर्मा (Vikram Sharma)",
			ConditionCategory: "General Consultation",
			Report: `मरीज विक्रम शर्मा, उम्र 40 वर्ष, ने सामान्य स्वास्थ्य परीक्षण और प्राथमिक परामर्श (General Triage & Consultation) प्राप्त किया है।
स्वर विश्लेषण सामान्य सीमा में (Arousal: 0.50, Valence: 0.50, Energy: 0.20) पाया गया है।
रक्तचाप और वाइटल्स नियंत्रित हैं, नियमित व्यायाम और स्वास्थ्य निगरानी की सलाह।`,
			Transcript:   "डॉक्टर साहब, मैं अपने सामान्य स्वास्थ्य जांच के लिए आया हूँ। हाल ही में मुझे हल्का बुखार और थकान महसूस हुई थी।",
			Symptom:      "General Health Checkup",
			Severity:     4,
			Temperature:  98.6,
			Arousal:      0.50,
			Valence:      0.50,
			Dominance:    0.50,
			Energy:       0.20,
			SpeakingRate: 105.0,
			Pitch:        145.0,
			PauseRatio:   0.22,
			Chat: []struct{ Role, Content string }{
				{"assistant", "नमस्ते! ट्रूवॉयस / वाइटलवॉइस में आपका स्वागत है। आज आपकी क्या सहायता कर सकता हूँ?"},
				{"user", "नमस्ते डॉक्टर साहब, मैं एक सामान्य स्वास्थ्य जांच कराना चाहता हूँ।"},
				{"assistant", "जरूर! क्या आपको हाल में बुखार, सिरदर्द या थकान जैसी कोई तकलीफ महसूस हुई है?"},
				{"user", "हाँ, पिछले कुछ दिनों से थोड़ी थकान महसूस हो रही थी।"},
			},
		},
		{
			Email:      "sudhanshu@vitalvoice.com",
			Password:   "password123",
			Name:       "Dr. Sudhanshu Kumar",
			Specialty:  "Full Stack Dev & UI/UX",
			Conditions: []string{"Hypertension", "Chest Pain", "Palpitations"},
			Bio:        "Lead Developer of VITALVOICE specializing in interventional cardiology and telemedicine interfaces.",
			AISummary:  "Dr. Sudhanshu is the Full Stack Lead for VITALVOICE, focusing on remote care pathways and cardiac patient workflows.",
			PatientName: "रमेश कुमार (Ramesh Kumar)",
			ConditionCategory: "Chest Pain",
			Report: `मरीज रमेश कुमार, उम्र 45 वर्ष, ने पिछले 24 घंटों में गंभीर सीने में दर्द (Chest Pain) और सांस फूलने की शिकायत की है। 
दर्द बाएं हाथ की ओर बढ़ता महसूस होता है। 
स्वर विश्लेषण में घबराहट और सांस लेने में कठिनाई के संकेत (उच्च Pause Ratio: 0.38, निम्न Valence: 0.22) मिले हैं। 
संभावित तीव्र कोरोनरी सिंड्रोम (Angina/Infarction) का संकेत। ईसीजी और तत्काल कार्डियक परामर्श की आवश्यकता है।`,
			Transcript:   "डॉक्टर साहब, मेरे सीने में बहुत भारीपन महसूस हो रहा है और जब मैं थोड़ा भी चलता हूँ तो यह दर्द मेरे बाएं कंधे और हाथ की तरफ जाता है। सांस लेने में भी बहुत तकलीफ हो रही है।",
			Symptom:      "Chest Pain",
			Severity:     8,
			Temperature:  98.6,
			Arousal:      0.78,
			Valence:      0.22,
			Dominance:    0.40,
			Energy:       0.19,
			SpeakingRate: 85.5,
			Pitch:        152.0,
			PauseRatio:   0.38,
			Chat: []struct{ Role, Content string }{
				{"assistant", "नमस्ते! मैं वाइटलवॉइस एआई असिस्टेंट हूँ। आज आपको क्या परेशानी हो रही है?"},
				{"user", "मेरे सीने में बहुत तेज दर्द और भारीपन लग रहा है।"},
				{"assistant", "क्या यह दर्द आपके हाथ या कंधे की तरफ भी जा रहा है, और क्या आपको सांस लेने में दिक्कत है?"},
				{"user", "हाँ, दर्द बाएं हाथ की तरफ जा रहा है और सांस फूल रही है।"},
			},
		},
		{
			Email:      "himanshu@vitalvoice.com",
			Password:   "password123",
			Name:       "Dr. Himanshu Kumar",
			Specialty:  "PPT and Documentation",
			Conditions: []string{"Influenza", "Fever", "Fatigue"},
			Bio:        "Documentation lead focused on clinical trials reporting and patient educational material.",
			AISummary:  "Dr. Himanshu coordinates clinical documentation and manages structured summaries for respiratory patients.",
			PatientName: "सुनीता सिंह (Sunita Singh)",
			ConditionCategory: "Fever",
			Report: `मरीज सुनीता सिंह, उम्र 38 वर्ष, को पिछले 3 दिनों से तेज बुखार (101.8°F), गले में खराश और अत्यधिक कमजोरी की शिकायत है।
स्वर विश्लेषण में ऊर्जा की कमी (Energy: 0.10) और भारी आवाज देखी गई है।
संभावित तीव्र वायरल संक्रमण (Acute Viral Fever)। पेरासिटामोल 650mg और भरपूर आराम की सलाह।`,
			Transcript:   "मुझे तीन दिन से बहुत तेज बुखार है, बदन टूट रहा है और गले में बहुत दर्द है। पानी पीने में भी तकलीफ हो रही है।",
			Symptom:      "Fever",
			Severity:     6,
			Temperature:  99.9,
			Arousal:      0.58,
			Valence:      0.32,
			Dominance:    0.44,
			Energy:       0.10,
			SpeakingRate: 88.0,
			Pitch:        140.0,
			PauseRatio:   0.28,
			Chat: []struct{ Role, Content string }{
				{"assistant", "नमस्ते! क्या तकलीफ है और बुखार कब से है?"},
				{"user", "तीन दिन से बुखार है और गले में बहुत दर्द है।"},
				{"assistant", "क्या आपको ठंड लग रही है या बदन में भी दर्द है?"},
				{"user", "हाँ, पूरा बदन दर्द कर रहा है।"},
			},
		},
		{
			Email:      "samir@vitalvoice.com",
			Password:   "password123",
			Name:       "Dr. Samir Kumar",
			Specialty:  "PPT and Documentation",
			Conditions: []string{"COPD", "Bronchitis", "Allergies"},
			Bio:        "Expert in pulmonary rehabilitation, presentation materials, and medical education.",
			AISummary:  "Dr. Samir specializes in patient documentation and rehabilitation programs for chronic lung disease (COPD).",
			PatientName: "राजेश यादव (Rajesh Yadav)",
			ConditionCategory: "COPD",
			Report: `मरीज राजेश यादव, उम्र 62 वर्ष, को पिछले 48 घंटों से सांस फूलने (COPD Exacerbation) और बलगम वाली खांसी की शिकायत है।
स्वर विश्लेषण में सांस की अत्यधिक कमी (Pause Ratio: 0.45) पाई गई है।
ब्रोंकोडायलेटर थेरेपी और ऑक्सीजन सैचुरेशन (SpO2) की तत्काल निगरानी की आवश्यकता है।`,
			Transcript:   "सांस लेने में बहुत तकलीफ हो रही है, थोड़ा सा चलते ही सांस फूल जाती है और छाती में बहुत जकड़न महसूस हो रही है।",
			Symptom:      "COPD Flareup",
			Severity:     9,
			Temperature:  99.1,
			Arousal:      0.80,
			Valence:      0.20,
			Dominance:    0.35,
			Energy:       0.07,
			SpeakingRate: 70.0,
			Pitch:        142.0,
			PauseRatio:   0.45,
			Chat: []struct{ Role, Content string }{
				{"assistant", "नमस्ते! सांस फूलने की दिक्कत कब से है?"},
				{"user", "दो दिन से बहुत ज्यादा है, बिल्कुल चला नहीं जा रहा है।"},
				{"assistant", "क्या आपको खांसी के साथ बलगम भी आ रहा है?"},
				{"user", "हाँ, बहुत ज्यादा बलगम आ रहा है।"},
			},
		},
		{
			Email:      "deepali@vitalvoice.com",
			Password:   "password123",
			Name:       "Dr. Deepali",
			Specialty:  "Research",
			Conditions: []string{"Migraine", "Vertigo", "Headache"},
			Bio:        "Neuroscience researcher studying digital biomarkers for neuropathic disorders.",
			AISummary:  "Dr. Deepali conducts primary research on voice emotion recognition and migraine vocal patterns.",
			PatientName: "पूजा पटेल (Pooja Patel)",
			ConditionCategory: "Migraine",
			Report: `मरीज पूजा पटेल, उम्र 29 वर्ष, को दाहिने हिस्से में तीव्र सिरदर्द (Migraine) और उल्टी की शिकायत है।
स्वर विश्लेषण में चिड़चिड़ापन और संवेदनशीलता (Arousal: 0.62) पाई गई है।
शांत एवं अंधेरे कमरे में विश्राम और माइग्रेन की दवाओं की सलाह।`,
			Transcript:   "कल से मेरे आधे सिर में बहुत तेज धक-धक करने वाला दर्द हो रहा है। रोशनी और आवाज बिल्कुल बर्दाश्त नहीं हो रही है।",
			Symptom:      "Migraine Attack",
			Severity:     8,
			Temperature:  98.4,
			Arousal:      0.62,
			Valence:      0.26,
			Dominance:    0.46,
			Energy:       0.11,
			SpeakingRate: 158.0,
			Pitch:        158.0,
			PauseRatio:   0.26,
			Chat: []struct{ Role, Content string }{
				{"assistant", "नमस्ते! सिरदर्द कब से है और क्या रोशनी से परेशानी हो रही है?"},
				{"user", "कल सुबह से है और लाइट देखने पर बहुत तेज उल्टी जैसा मन हो रहा है।"},
			},
		},
		{
			Email:      "kanaklata@vitalvoice.com",
			Password:   "password123",
			Name:       "Dr. Kanaklata",
			Specialty:  "Presentation",
			Conditions: []string{"Influenza", "Cough", "Cold"},
			Bio:        "Clinical presentation designer focused on telehealth adoption and public health outreach.",
			AISummary:  "Dr. Kanaklata coordinates public health presentations and analyses of viral spread dynamics.",
			PatientName: "अमित कुमार (Amit Kumar)",
			ConditionCategory: "Influenza",
			Report: `मरीज अमित कुमार, उम्र 26 वर्ष, को पिछले 2 दिनों से बहती नाक, खांसी और मध्यम बुखार की शिकायत है।
स्वर विश्लेषण में बंद नाक (Nasal Congestion) के स्वर प्रभाव देखे गए हैं।
सामान्य इन्फ्लूएंजा। भाप लेने और हाइड्रेशन की सलाह।`,
			Transcript:   "नाक बंद है, गले में खराश है और कल रात से हल्का बुखार भी महसूस हो रहा है। बहुत खांसी आ रही है।",
			Symptom:      "Influenza Symptoms",
			Severity:     5,
			Temperature:  99.9,
			Arousal:      0.50,
			Valence:      0.40,
			Dominance:    0.50,
			Energy:       0.15,
			SpeakingRate: 102.0,
			Pitch:        165.0,
			PauseRatio:   0.22,
			Chat: []struct{ Role, Content string }{
				{"assistant", "नमस्ते! नाक बहने और खांसी की समस्या कब से है?"},
				{"user", "दो दिन से है और बुखार भी है।"},
			},
		},
		{
			Email:      "khushi@vitalvoice.com",
			Password:   "password123",
			Name:       "Dr. Khushi Kumari",
			Specialty:  "Presentation",
			Conditions: []string{"Fatigue", "Anemia", "Weakness"},
			Bio:        "Dedicated specialist in chronic fatigue, nutritional deficiencies, and health tracking.",
			AISummary:  "Dr. Khushi focuses on patient outcomes, presentations of vital trends, and anemia screening.",
			PatientName: "नेहा शर्मा (Neha Sharma)",
			ConditionCategory: "Fatigue",
			Report: `मरीज नेहा शर्मा, उम्र 32 वर्ष, को पिछले 2 हफ्तों से लगातार अत्यधिक थकान (Chronic Fatigue) और चक्कर आने की शिकायत है।
स्वर विश्लेषण में स्वर ऊर्जा की भारी कमी (Energy: 0.06) पाई गई है जो शारीरिक दुर्बलता दर्शाती है।
रक्त जांच (CBC/Iron Profile) और पोषण पूरकों की सलाह।`,
			Transcript:   "मुझे हमेशा बहुत कमजोरी महसूस होती है, थोड़ा सा काम करते ही चक्कर आने लगता है और सोने के बाद भी थकान दूर नहीं होती।",
			Symptom:      "Chronic Fatigue",
			Severity:     7,
			Temperature:  98.6,
			Arousal:      0.45,
			Valence:      0.30,
			Dominance:    0.40,
			Energy:       0.06,
			SpeakingRate: 75.0,
			Pitch:        130.0,
			PauseRatio:   0.35,
			Chat: []struct{ Role, Content string }{
				{"assistant", "नमस्ते! थकान और कमजोरी की समस्या कब से है?"},
				{"user", "दो हफ्तों से बहुत ज्यादा है, काम करने की बिलकुल हिम्मत नहीं होती।"},
			},
		},
	}

	for _, doc := range docs {
		var userID string
		err = db.QueryRow("SELECT id FROM users WHERE email = $1", doc.Email).Scan(&userID)
		if err != nil {
			if err == sql.ErrNoRows {
				err = db.QueryRow("INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id", doc.Email, passHash).Scan(&userID)
				if err != nil {
					return fmt.Errorf("failed to insert user %s: %w", doc.Email, err)
				}
				log.Printf("[Auto-Seed] Created user account for %s", doc.Email)
			} else {
				return fmt.Errorf("failed to check user: %w", err)
			}
		} else {
			_, _ = db.Exec("UPDATE users SET password_hash = $1 WHERE id = $2", passHash, userID)
		}

		var profileID string
		err = db.QueryRow("SELECT id FROM doctor_profiles WHERE user_id = $1", userID).Scan(&profileID)
		if err != nil {
			if err == sql.ErrNoRows {
				conditionsStr := "{" + strings.Join(doc.Conditions, ",") + "}"
				err = db.QueryRow(`
					INSERT INTO doctor_profiles (user_id, name, specialty, conditions, bio, ai_summary)
					VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
					userID, doc.Name, doc.Specialty, conditionsStr, doc.Bio, doc.AISummary).Scan(&profileID)
				if err != nil {
					return fmt.Errorf("failed to insert profile for %s: %w", doc.Name, err)
				}
				log.Printf("[Auto-Seed] Created doctor profile for %s", doc.Name)
			} else {
				return fmt.Errorf("failed to check profile: %w", err)
			}
		} else {
			conditionsStr := "{" + strings.Join(doc.Conditions, ",") + "}"
			_, err = db.Exec(`
				UPDATE doctor_profiles 
				SET name = $1, specialty = $2, conditions = $3, bio = $4, ai_summary = $5 
				WHERE id = $6`, doc.Name, doc.Specialty, conditionsStr, doc.Bio, doc.AISummary, profileID)
			if err != nil {
				return fmt.Errorf("failed to update profile for %s: %w", doc.Name, err)
			}
		}

		// Clean up existing patients for this doctor to start fresh
		_, err = db.Exec("DELETE FROM histories WHERE doctor_id = $1", userID)
		if err != nil {
			return fmt.Errorf("failed to clean up histories for doctor %s: %w", doc.Name, err)
		}

		// Insert patient history
		patientToken := "token-" + uuid.New().String()[:8]
		var historyID string
		err = db.QueryRow(`
			INSERT INTO histories (doctor_id, condition_category, patient_name, patient_token, aadhaar_hash)
			VALUES ($1, $2, $3, $4, NULL) RETURNING id`,
			userID, doc.ConditionCategory, doc.PatientName, patientToken).Scan(&historyID)
		if err != nil {
			return fmt.Errorf("failed to insert patient history: %w", err)
		}

		// Insert clinical report summary
		_, err = db.Exec(`
			INSERT INTO reports (health_history_id, content)
			VALUES ($1, $2)`,
			historyID, doc.Report)
		if err != nil {
			return fmt.Errorf("failed to insert patient report: %w", err)
		}

		// Insert timeline event
		var eventID string
		err = db.QueryRow(`
			INSERT INTO timeline_events (health_history_id, transcript, symptom, severity, temperature)
			VALUES ($1, $2, $3, $4, $5) RETURNING id`,
			historyID, doc.Transcript, doc.Symptom, doc.Severity, doc.Temperature).Scan(&eventID)
		if err != nil {
			return fmt.Errorf("failed to insert timeline event: %w", err)
		}

		// Insert voice analysis
		_, err = db.Exec(`
			INSERT INTO voice_analysis (timeline_event_id, arousal, valence, dominance, energy, speaking_rate, pitch, pause_ratio)
			VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
			eventID, doc.Arousal, doc.Valence, doc.Dominance, doc.Energy, doc.SpeakingRate, doc.Pitch, doc.PauseRatio)
		if err != nil {
			return fmt.Errorf("failed to insert voice analysis: %w", err)
		}

		// Insert conversation messages
		for _, msg := range doc.Chat {
			_, err = db.Exec(`
				INSERT INTO conversation_messages (health_history_id, role, content)
				VALUES ($1, $2, $3)`,
				historyID, msg.Role, msg.Content)
			if err != nil {
				return fmt.Errorf("failed to insert conversation message: %w", err)
			}
		}
	}

	return nil
}
