require("dotenv").config();

if (!process.env.GEMINI_API_KEY) {
  console.error("GAGAL: GEMINI_API_KEY tidak tersedia di backend/.env.");
  process.exitCode = 1;
} else {
  process.env.CHATBOT_BATAS_WAKTU_MS = "1";

  const { kirimKeNLP, getFallbackResponse } = require("../src/services/chatbotService");

  async function main() {
    console.log("TC-CB-06: uji timeout chatbot lokal (1 ms)");
    const hasil = await kirimKeNLP("Tes timeout lokal TC-CB-06");

    console.log(`sumber: ${hasil.sumber}`);
    console.log(`jawaban: ${hasil.jawaban}`);

    if (hasil.sumber !== "fallback" || hasil.jawaban !== getFallbackResponse()) {
      console.error("GAGAL: respons fallback tidak sesuai.");
      process.exitCode = 1;
      return;
    }

    console.log("LULUS: timeout menghasilkan respons fallback.");
  }

  main().catch((err) => {
    console.error("GAGAL:", err.message);
    process.exitCode = 1;
  });
}
