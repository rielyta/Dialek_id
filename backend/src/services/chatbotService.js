const {
  INSTRUKSI_SISTEM,
  ATURAN_BATASAN,
  CONTOH_JAWABAN,
  MAKS_TOKEN_JAWABAN,
} = require("./chatbotPrompt");

const NLP_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const NLP_URL = `https://generativelanguage.googleapis.com/v1beta/models/${NLP_MODEL}:generateContent`;
const BATAS_WAKTU_MS = Number(process.env.CHATBOT_BATAS_WAKTU_MS) || 2000;

function getFallbackResponse() {
  return "Maaf, Chatbot sedang tidak dapat merespons. Silakan coba beberapa saat lagi.";
}

function susunPermintaan(pertanyaan, konteks, riwayat) {
  let instruksi = `${INSTRUKSI_SISTEM} ${ATURAN_BATASAN}`;
  if (konteks) {
    instruksi += ` Konteks dari halaman yang sedang dibuka pengguna: ${konteks}`;
  }
  const isi = [];
  for (const item of [...CONTOH_JAWABAN, ...riwayat]) {
    isi.push({ role: "user", parts: [{ text: item.pertanyaan }] });
    isi.push({ role: "model", parts: [{ text: item.jawaban }] });
  }
  isi.push({ role: "user", parts: [{ text: pertanyaan }] });
  return { instruksi, isi };
}

function formatDetailGalat(data) {
  const error = data?.error;
  const status =
    typeof error?.status === "string" && /^[A-Z0-9_]{1,80}$/.test(error.status)
      ? error.status
      : "";
  const reason = Array.isArray(error?.details)
    ? error.details
        .map((item) => item?.reason)
        .find((item) => typeof item === "string" && /^[A-Z0-9_]{1,80}$/.test(item))
    : "";
  const message = typeof error?.message === "string" ? error.message.toLowerCase() : "";
  let kategori = "";
  if (/(api key|apikey).*(invalid|not valid|expired)/.test(message)) {
    kategori = "API_KEY_INVALID";
  } else if (/(model).*(not found|not supported|does not exist|unavailable)/.test(message)) {
    kategori = "MODEL_UNAVAILABLE";
  } else if (/quota|rate limit|resource_exhausted/.test(message)) {
    kategori = "QUOTA_OR_RATE_LIMIT";
  } else if (/permission|unauthorized|forbidden/.test(message)) {
    kategori = "API_PERMISSION_DENIED";
  } else if (/invalid argument|invalid request|bad request/.test(message)) {
    kategori = "INVALID_REQUEST";
  }

  return [status, reason, kategori].filter(Boolean).join("; ");
}

async function kirimKeNLP(pertanyaan, konteks = "", riwayat = []) {
  const kunci = process.env.GEMINI_API_KEY;
  if (!kunci) {
    console.error("[chatbotService] GEMINI_API_KEY belum diisi, memakai fallback");
    return { jawaban: getFallbackResponse(), sumber: "fallback" };
  }

  try {
    const { instruksi, isi } = susunPermintaan(pertanyaan, konteks, riwayat);
    const res = await fetch(NLP_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": kunci,
      },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: instruksi }] },
        contents: isi,
        generationConfig: { maxOutputTokens: MAKS_TOKEN_JAWABAN },
      }),
      signal: AbortSignal.timeout(BATAS_WAKTU_MS),
    });

    if (!res.ok) {
      let data;
      try {
        data = await res.json();
      } catch {
        data = null;
      }
      const detail = formatDetailGalat(data);
      console.error(
        `[chatbotService] NLP membalas status ${res.status}${detail ? ` (${detail})` : ""}`,
      );
      return { jawaban: getFallbackResponse(), sumber: "fallback" };
    }

    const data = await res.json();
    const bagian = data?.candidates?.[0]?.content?.parts;
    const jawaban = Array.isArray(bagian) ? bagian.map((b) => b.text || "").join("") : "";
    if (jawaban.trim() === "") {
      console.error("[chatbotService] NLP membalas tanpa isi jawaban:", data?.candidates?.[0]?.finishReason);
      return { jawaban: getFallbackResponse(), sumber: "fallback" };
    }
    return { jawaban: jawaban.trim(), sumber: "nlp" };
  } catch (err) {
    console.error("[chatbotService] NLP gagal atau melewati batas waktu:", err.name, err.message);
    return { jawaban: getFallbackResponse(), sumber: "fallback" };
  }
}

module.exports = { kirimKeNLP, getFallbackResponse, susunPermintaan };