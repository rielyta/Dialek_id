const assert = require("node:assert/strict");
const Module = require("node:module");
const express = require("express");

process.env.CHATBOT_BATAS_WAKTU_MS = "1";
process.env.GEMINI_API_KEY = "local-e2e-test-key";

const riwayatPesan = new Map();

function koleksiPesan(uid) {
  return {
    orderBy() {
      return this;
    },
    limit() {
      return this;
    },
    async get() {
      const dokumen = riwayatPesan.get(uid) || [];
      return {
        docs: dokumen.map((data, i) => ({
          id: `pesan-${i + 1}`,
          data: () => data,
        })),
      };
    },
    async add(data) {
      const dokumen = riwayatPesan.get(uid) || [];
      dokumen.push(data);
      riwayatPesan.set(uid, dokumen);
      return { id: `pesan-${dokumen.length}` };
    },
  };
}

const fakeFirebaseAdmin = {
  auth: {
    async verifyIdToken(token) {
      if (token !== "local-e2e-token") throw new Error("Token lokal tidak valid.");
      return { uid: "tc-cb-06-local-user" };
    },
  },
  db: {
    collection(name) {
      if (name !== "Chatbot") throw new Error(`Koleksi tak terduga: ${name}`);
      return {
        doc(uid) {
          return {
            collection(namePesan) {
              if (namePesan !== "Pesan") throw new Error(`Subkoleksi tak terduga: ${namePesan}`);
              return koleksiPesan(uid);
            },
          };
        },
      };
    },
  },
};

const waktuUji = new Date();
const load = Module._load;
Module._load = function (request, parent, ...args) {
  if (request.endsWith("config/firebaseAdmin")) return fakeFirebaseAdmin;
  if (request === "firebase-admin/firestore") {
    return { Timestamp: { now: () => ({ toDate: () => waktuUji }) } };
  }
  return load.call(this, request, parent, ...args);
};

const router = require("./src/routes/chatbotRoutes");
Module._load = load;

const app = express();
app.use(express.json());
app.use("/api/chatbot", router);

const fetchAsli = global.fetch;
global.fetch = (input, options = {}) => {
  const url = typeof input === "string" ? input : input.url;
  if (!url.startsWith("https://generativelanguage.googleapis.com/")) {
    return fetchAsli(input, options);
  }

  return new Promise((resolve, reject) => {
    const signal = options.signal;
    const timeout = () => {
      const error = new Error("Simulasi timeout Gemini lokal.");
      error.name = "TimeoutError";
      reject(error);
    };
    if (signal.aborted) timeout();
    else signal.addEventListener("abort", timeout, { once: true });
  });
};

async function main() {
  const server = await new Promise((resolve, reject) => {
    const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
    instance.once("error", reject);
  });

  try {
    const address = server.address();
    const response = await fetchAsli(`http://127.0.0.1:${address.port}/api/chatbot`, {
      method: "POST",
      headers: {
        Authorization: "Bearer local-e2e-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ pesan: "Tes timeout TC-CB-06" }),
    });
    const body = await response.json();
    const data = body.data;

    assert.equal(response.status, 200);
    assert.equal(data.sumber, "fallback");
    assert.equal(data.jawaban, "Maaf, Chatbot sedang tidak dapat merespons. Silakan coba beberapa saat lagi.");
    assert.equal(data.tersimpan, true);
    assert.equal(riwayatPesan.get("tc-cb-06-local-user").length, 1);

    console.log("TC-CB-06: Node.js E2E lokal");
    console.log(`HTTP status: ${response.status}`);
    console.log(`sumber: ${data.sumber}`);
    console.log(`jawaban: ${data.jawaban}`);
    console.log(`tersimpan: ${data.tersimpan}`);
    console.log("LULUS: route chatbot mengembalikan fallback dan menyimpan riwayat lokal.");
  } finally {
    global.fetch = fetchAsli;
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

main().catch((error) => {
  console.error("GAGAL:", error);
  process.exitCode = 1;
});
