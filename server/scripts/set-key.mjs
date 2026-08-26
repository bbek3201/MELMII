#!/usr/bin/env node
// Writes GEMINI_API_KEY into server/.env.local without the user having to
// find and hand-edit the right file (a previous attempt edited .env.example
// by mistake, which has no effect).
//
// Usage: npm run key -- AIzaSy...

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const envPath = join(here, "..", ".env.local");

// npm's `--` separator can survive into argv depending on how the script was
// invoked (especially when one npm script forwards to another), so ignore any
// bare "--" arguments and strip a leading "--" that got glued onto the key.
const key = process.argv
  .slice(2)
  .filter((a) => a !== "--")
  .map((a) => a.trim().replace(/^-+/, ""))
  .find((a) => a.length > 0);

if (!key) {
  console.error("\n❌ Key дамжуулаагүй байна.\n");
  console.error("Хэрэглэх нь:  npm run key -- <ТАНЫ_KEY>");
  console.error("Жишээ:        npm run key -- AIzaSyD1234...\n");
  console.error("Key авах: https://aistudio.google.com/apikey\n");
  process.exit(1);
}

if (key.startsWith("GEMINI_API_KEY")) {
  console.error("\n❌ Зөвхөн key-гээ дамжуулна уу, 'GEMINI_API_KEY=' хэсгийг нь биш.\n");
  process.exit(1);
}

// Google AI Studio issues keys starting with "AIza" (classic) or "AQ."
// (newer). Warn on anything else but don't block, in case the format changes
// again or a different provider's key is being set deliberately.
if (!key.startsWith("AIza") && !key.startsWith("AQ.")) {
  console.warn(
    "⚠️  Анхаар: Gemini key ихэвчлэн 'AIza' эсвэл 'AQ.'-аар эхэлдэг. Зөв эсэхээ шалгаарай.\n"
  );
}

let content = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";

if (/^GEMINI_API_KEY=.*$/m.test(content)) {
  content = content.replace(/^GEMINI_API_KEY=.*$/m, `GEMINI_API_KEY=${key}`);
} else {
  content += `${content.endsWith("\n") || content === "" ? "" : "\n"}GEMINI_API_KEY=${key}\n`;
}

writeFileSync(envPath, content, "utf8");

console.log(`\n✅ Key хадгалагдлаа (${key.length} тэмдэгт) → server/.env.local`);
console.log("\nДараа нь:");
console.log("  1. Backend-ээ дахин асаана:  npm run dev");
console.log("  2. Шалгана:                  curl -s localhost:4000/api/health\n");
console.log("  warnings хоосон болсон бол камер ҮНЭХЭЭР танина.\n");
