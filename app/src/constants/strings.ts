// Every user-facing string lives here, in Mongolian, so copy stays
// consistent between what's spoken and what's shown/read by TalkBack /
// VoiceOver.

export const strings = {
  appName: "МЭЛМИЙ",

  // The app has a single always-on screen: camera live, tap to ask
  // anything, hear the answer, tap again to ask the next thing. No menu —
  // per product feedback, a blind user shouldn't have to navigate a list of
  // mode buttons before they can ask a question.
  live: {
    welcome:
      "МЭЛМИЙ бэлэн боллоо. Орчныг тань ажиглаж эхэллээ. " +
      "Асуух бол дэлгэцийг дарна уу. Яаралтай тусламж бол дээд хэсгийг дарна уу.",
    tapToAsk: "Асуухын тулд дэлгэцийг дарна уу.",
    recordingStarted: "Бичиж эхэллээ. Дуусахад дахин дарна уу.",
    recordingStopped: "Асуултыг ойлголоо. Тайлбарлаж байна.",
    tapToStop: "Дуусгахын тулд дахин дарна уу.",
    analyzing: "Түр хүлээнэ үү. Тайлбарлаж байна.",

    // Continuous watch (blueprint §4)
    watching: "Ажиглаж байна.",
    watchStopped: "Ажиглалтыг зогсоолоо. Дахин эхлүүлэх бол дэлгэцийг удаан дарна уу.",
    watchResumed: "Ажиглалтыг дахин эхлүүллээ.",
    nothingToRepeat: "Давтах зүйл алга.",

    // Connection health. Silence because the backend is unreachable sounds
    // exactly like silence because the room is empty, so the app says which
    // one it is — once per transition, not once per failed tick.
    connectionLost:
      "Сервертэй холбогдож чадахгүй байна. Интернэт холболтоо шалгана уу.",
    connectionRestored: "Холболт сэргэлээ. Ажиглалт үргэлжилж байна.",

    // Mode confirmations (spoken when a voice command switches mode)
    modeText: "Унших горим.",
    modeMoney: "Мөнгө таних горим.",
    modeObject: "Энэ юу вэ горим.",
    modeProduct: "Бүтээгдэхүүн таних горим.",
  },

  sosEntry: {
    label: "Тусламж",
    hint: "Яаралтай тусламж дуудахын тулд дарна уу.",
  },

  sos: {
    confirmPrompt:
      "Та яаралтай тусламж дуудах гэж байна. Баталгаажуулахын тулд дахин дарна уу.",
    calling: "Яаралтай дугаарт залгаж байна.",
    smsSent: "Тусламжийн мессеж илгээгдлээ.",
    smsFailed: "Мессеж илгээж чадсангүй.",
    cancelled: "Тусламж дуудахыг цуцаллаа.",
    locationIncluded: "Байршил мессежид орсон байна.",
    locationNotIncluded: "Байршилгүйгээр мессеж илгээгдлээ.",
  },

  errors: {
    cameraPermissionDenied: "Камер ашиглах зөвшөөрөл шаардлагатай байна.",
    microphonePermissionDenied: "Микрофон ашиглах зөвшөөрөл шаардлагатай байна.",
    locationPermissionDenied: "Байршил ашиглах зөвшөөрөл олгогдоогүй байна.",
    aiFailed: "Уучлаарай, одоогоор зургийг таньж чадсангүй. Дахин оролдоно уу.",
    noInternet: "Интернет холболт байхгүй байна.",
    generic: "Алдаа гарлаа. Дахин оролдоно уу.",
  },
};
