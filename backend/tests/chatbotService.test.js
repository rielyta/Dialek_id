const test = require("node:test");
const assert = require("node:assert");
const { kirimKeNLP, getFallbackResponse } = require("../src/services/chatbotService");

test("respons NLP non-2xx mencatat alasan tanpa membocorkan API key atau pertanyaan", async () => {
  const fetchAsli = global.fetch;
  const errorAsli = console.error;
  const kunciAsli = process.env.GEMINI_API_KEY;
  const kunci = "kunci-rahasia-uji";
  const pertanyaan = "teks-pribadi-uji";
  let log = "";

  process.env.GEMINI_API_KEY = kunci;
  global.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    assert.deepStrictEqual(request.generationConfig, { maxOutputTokens: 1024 });
    return {
      ok: false,
      status: 400,
      json: async () => ({
        error: {
          status: "INVALID_ARGUMENT",
          message: `API key not valid. Request content: ${pertanyaan}`,
        },
      }),
    };
  };
  console.error = (pesan) => {
    log = pesan;
  };

  try {
    const hasil = await kirimKeNLP(pertanyaan);

    assert.deepStrictEqual(hasil, { jawaban: getFallbackResponse(), sumber: "fallback" });
    assert.match(log, /status 400 \(INVALID_ARGUMENT; API_KEY_INVALID\)/);
    assert.doesNotMatch(log, new RegExp(kunci));
    assert.doesNotMatch(log, new RegExp(pertanyaan));
  } finally {
    global.fetch = fetchAsli;
    console.error = errorAsli;
    if (kunciAsli === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = kunciAsli;
    }
  }
});
