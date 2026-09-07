export type LanguageOption = {
  code: string;
  name: string;
  nativeLabel: string;
};

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: "en", name: "English", nativeLabel: "English" },
  { code: "hi", name: "Hindi", nativeLabel: "हिंदी" },
  { code: "pa", name: "Punjabi", nativeLabel: "ਪੰਜਾਬੀ" },
  { code: "bn", name: "Bengali", nativeLabel: "বাংলা" },
  { code: "te", name: "Telugu", nativeLabel: "తెలుగు" },
  { code: "mr", name: "Marathi", nativeLabel: "मराठी" },
  { code: "ta", name: "Tamil", nativeLabel: "தமிழ்" },
  { code: "ur", name: "Urdu", nativeLabel: "اردو" },
  { code: "gu", name: "Gujarati", nativeLabel: "ગુજરાતી" },
  { code: "kn", name: "Kannada", nativeLabel: "ಕನ್ನಡ" },
  { code: "or", name: "Odia", nativeLabel: "ଓଡ଼ିଆ" },
  { code: "ml", name: "Malayalam", nativeLabel: "മലയാളം" },
  { code: "as", name: "Assamese", nativeLabel: "অসমীয়া" },
];

// Translations dictionary across all 12+ supported Indian languages
export const PHRASE_TRANSLATIONS: Record<string, Record<string, string>> = {
  "hi": {
    "I have been having pain since yesterday.": "मुझे कल से दर्द हो रहा है।",
    "How are you feeling today?": "आज आप कैसा महसूस कर रहे हैं?",
    "I am feeling a bit better today.": "मुझे आज थोड़ा बेहतर महसूस हो रहा है।",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "ईमानदारी से कहूं तो, मैं ठीक हूं। नींद अच्छी आ रही है, मिजाज ठीक है।",
    "I have a fever and cough.": "मुझे बुखार और खांसी है।",
    "Where does it hurt?": "आपको कहां दर्द हो रहा है?",
    "Take this medicine twice a day.": "यह दवा दिन में दो बार लें।",
  },
  "pa": {
    "I have been having pain since yesterday.": "ਮੈਨੂੰ ਕੱਲ੍ਹ ਤੋਂ ਦਰਦ ਹੋ ਰਿਹਾ ਹੈ।",
    "How are you feeling today?": "ਅੱਜ ਤੁਸੀਂ ਕਿਵੇਂ ਮਹਿਸੂਸ ਕਰ ਰਹੇ ਹੋ?",
    "I am feeling a bit better today.": "ਮੈਨੂੰ ਅੱਜ ਕੁਝ ਬਿਹਤਰ ਮਹਿਸੂਸ ਹੋ ਰਿਹਾ ਹੈ।",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "ਇਮਾਨਦਾਰੀ ਨਾਲ, ਮੈਂ ਠੀਕ ਹਾਂ। ਨੀਂਦ ਚੰਗੀ ਆ ਰਹੀ ਹੈ।",
    "I have a fever and cough.": "ਮੈਨੂੰ ਬੁਖਾਰ ਅਤੇ ਖੰਘ ਹੈ।",
    "Where does it hurt?": "ਤੁਹਾਨੂੰ ਕਿੱਥੇ ਦਰਦ ਹੋ ਰਿਹਾ ਹੈ?",
  },
  "bn": {
    "I have been having pain since yesterday.": "গতকাল থেকে আমার ব্যথা হচ্ছে।",
    "How are you feeling today?": "আজ আপনি কেমন অনুভব করছেন?",
    "I am feeling a bit better today.": "আজ আমি কিছুটা ভালো বোধ করছি।",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "সত্যি বলতে, আমি ভালো আছি। ঘুম ভালো হচ্ছে।",
    "I have a fever and cough.": "আমার জ্বর ও কাশি হয়েছে।",
    "Where does it hurt?": "আপনার কোথায় ব্যথা করছে?",
  },
  "te": {
    "I have been having pain since yesterday.": "నాకు నిన్నటి నుండి నొప్పులుగా ఉంది.",
    "How are you feeling today?": "ఈరోజు మీకు ఎలా అనిపిస్తోంది?",
    "I am feeling a bit better today.": "ఈరోజు నాకు కొంచెం నయంగా ఉంది.",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "నిజం చెప్పాలంటే, నేను బాగానే ఉన్నాను.",
    "I have a fever and cough.": "నాకు జ్వరం మరియు దగ్గు ఉన్నాయి.",
    "Where does it hurt?": "మీకు ఎక్కడ నొప్పుగా ఉంది?",
  },
  "mr": {
    "I have been having pain since yesterday.": "मला कालपासून त्रास/दुखणे होत आहे.",
    "How are you feeling today?": "आज तुम्हाला कसे वाटत आहे?",
    "I am feeling a bit better today.": "मला आज थोडे बरे वाटत आहे.",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "प्रामाणिकपणे सांगायचे तर, मी ठीक आहे.",
    "I have a fever and cough.": "मला ताप आणि खोकला आहे.",
    "Where does it hurt?": "तुम्हाला कोठे दुखत आहे?",
  },
  "ta": {
    "I have been having pain since yesterday.": "எனக்கு நேற்று முதல் வலி இருக்கிறது.",
    "How are you feeling today?": "இன்று நீங்கள் எப்படி உணர்கிறீர்கள்?",
    "I am feeling a bit better today.": "இன்று எனக்கு கொஞ்சம் பரவாயில்லை.",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "உண்மையைச் சொன்னால், நான் நலமாக இருக்கிறேன்.",
    "I have a fever and cough.": "எனக்கு காய்ச்சலும் இருமலும் உள்ளது.",
    "Where does it hurt?": "உங்களுக்கு எங்கே வலிக்கிறது?",
  },
  "ur": {
    "I have been having pain since yesterday.": "مجھے کل سے درد ہو رہا ہے۔",
    "How are you feeling today?": "آج آپ کیسا محسوس کر رہے ہیں؟",
    "I am feeling a bit better today.": "مجھے آج تھوڑا بہتر محسوس ہو رہا ہے۔",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "سچ کہوں تو، میں ٹھیک ہوں۔ نیند اچھی آ رہی ہے۔",
    "I have a fever and cough.": "مجھے بخار اور کھانسی ہے۔",
    "Where does it hurt?": "آپ کو کہاں درد ہو رہا ہے؟",
  },
  "gu": {
    "I have been having pain since yesterday.": "મને ગઈકાલથી દુખાવો થઈ રહ્યો છે.",
    "How are you feeling today?": "આજે તમને કેવું લાગે છે?",
    "I am feeling a bit better today.": "મને આજે થોડું સારું લાગે છે.",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "સાચું કહું તો, હું સારું છું.",
    "I have a fever and cough.": "મને તાવ અને કફ છે.",
  },
  "kn": {
    "I have been having pain since yesterday.": "ನನಗೆ ನಿನ್ನೆಯಿಂದ ನೋವು ಉಂಟಾಗುತ್ತಿದೆ.",
    "How are you feeling today?": "ಇಂದು ನಿಮಗೆ ಹೇಗನಿಸುತ್ತಿದೆ?",
    "I am feeling a bit better today.": "ನನಗೆ ಇಂದು ಸ್ವಲ್ಪ ಉತ್ತಮವೆನಿಸುತ್ತಿದೆ.",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "ನಿಜ ಹೇಳಬೇಕೆಂದರೆ, ನಾನು ಚೆನ್ನಾಗಿದ್ದೇನೆ.",
    "I have a fever and cough.": "ನನಗೆ ಜ್ವರ ಮತ್ತು ಕೆಮ್ಮು ಇದೆ.",
  },
  "or": {
    "I have been having pain since yesterday.": "ମୋତେ ଗତକାଲିଠାରୁ ଯନ୍ତ୍ରଣା ହେଉଛି।",
    "How are you feeling today?": "ଆଜି ଆପଣ କିପରି ଅନୁଭବ କରୁଛନ୍ତି?",
    "I am feeling a bit better today.": "ଆଜି ମୋତେ ଟିକେ ଭଲ ଲାଗୁଛି।",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "ସତ କହିବାକୁ ଗଲେ, ମୁଁ ଭଲ ଅଛି।",
    "I have a fever and cough.": "ମୋତେ ଜ୍ଵର ଏବଂ କାଶ ହୋଇଛି।",
  },
  "ml": {
    "I have been having pain since yesterday.": "ഇന്നലെ മുതൽ എനിക്ക് വേദനയുണ്ട്.",
    "How are you feeling today?": "ഇന്ന് നിങ്ങൾക്ക് എങ്ങനെ തോന്നുന്നു?",
    "I am feeling a bit better today.": "ഇന്ന് എനിക്ക് കുറച്ചുകൂടി ഭേദമുണ്ട്.",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "ശരിക്കും പറഞ്ഞാൽ എനിക്ക് കുഴപ്പമൊന്നുമില്ല.",
    "I have a fever and cough.": "എനിക്ക് പനിയും ചുമയുമുണ്ട്.",
  },
  "as": {
    "I have been having pain since yesterday.": "মোৰ কালিৰে পৰা বিষ হৈ আছে।",
    "How are you feeling today?": "আজিলৈ আপোনাৰ কেনেকুৱা লাগিছে?",
    "I am feeling a bit better today.": "আজি মোৰ অলপ ভাল লাগিছে।",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "সঁচা ক’বলৈ গ’লে, মই ভালে আছোঁ।",
    "I have a fever and cough.": "মোৰ জ্বৰ আৰু কাহ হৈছে।",
  },
  "en": {
    "I have been having pain since yesterday.": "I have been having pain since yesterday.",
    "How are you feeling today?": "How are you feeling today?",
    "I am feeling a bit better today.": "I am feeling a bit better today.",
    "Honestly, I'm fine. Sleeping well, mood is okay.": "Honestly, I'm fine. Sleeping well, mood is okay.",
    "I have a fever and cough.": "I have a fever and cough.",
  }
};

/**
 * Get translated text for a given source string and target language code.
 */
export function getTranslatedCaption(text: string, targetLangCode: string): string {
  if (!text) return "";
  const langDict = PHRASE_TRANSLATIONS[targetLangCode];
  if (langDict && langDict[text]) {
    return langDict[text];
  }
  // Fallback: If exact phrase not in dictionary and target is English, return text
  if (targetLangCode === "en") return text;
  // If exact phrase not found, return original text or localized placeholder tag
  return text;
}
