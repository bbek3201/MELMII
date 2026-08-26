// Tests the on-device motion gate that decides whether a watch tick spends
// an AI call. The dangerous failure direction is skipping too eagerly: that
// makes the app go silent, which for a blind user is worse than a wasted API
// call. These cases pin down that a missing sensor or a long quiet period
// always still results in a look.
//
// Run with: npm test  (from app/)
import { shouldAnalyze } from "../motionGate";

const OPTS = { motionThreshold: 0.35, stillRecheckMs: 30000 };

const cases: [string, boolean, boolean][] = [
  // [name, actual, expected]
  [
    "Мэдрэгч байхгүй (null) → ЗААВАЛ шинжилнэ (чимээгүй болохоос сэргийлнэ)",
    shouldAnalyze(null, 0, OPTS),
    true,
  ],
  [
    "Мэдрэгчгүй + удаан хугацаа өнгөрсөн → шинжилнэ",
    shouldAnalyze(null, 999999, OPTS),
    true,
  ],
  ["Утас хөдөлсөн → шинжилнэ", shouldAnalyze(2.5, 1000, OPTS), true],
  [
    "Босго дээр яг таарсан → шинжилнэ (>= харьцуулалт)",
    shouldAnalyze(0.35, 1000, OPTS),
    true,
  ],
  ["Утас тогтвортой, саяхан харсан → алгасана", shouldAnalyze(0.01, 1000, OPTS), false],
  [
    "Огт хөдөлгөөнгүй, гэхдээ удаан болсон → дахин харна (орчин өөрөө өөрчлөгдсөн байж болно)",
    shouldAnalyze(0, 30000, OPTS),
    true,
  ],
  [
    "Тогтвортой, recheck хугацаа болоогүй → алгасана",
    shouldAnalyze(0, 29999, OPTS),
    false,
  ],
];

let pass = 0;
let fail = 0;
for (const [name, actual, expected] of cases) {
  if (actual === expected) {
    pass++;
    console.log(`✅ ${name}`);
  } else {
    fail++;
    console.log(`❌ ${name}\n   хүлээсэн: ${expected}, гарсан: ${actual}`);
  }
}

console.log(`\n=== ${pass} passed, ${fail} failed ===`);
if (fail > 0) process.exit(1);
