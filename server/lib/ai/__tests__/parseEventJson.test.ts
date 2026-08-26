// Checks that the event JSON returned by the vision model survives the usual
// LLM output quirks — markdown fences, prose wrapped around the JSON, invalid
// enum values — and that safety-critical behaviour holds: a hazard is always
// spoken even if the model tried to suppress it.
//
// Run with: npm test  (from server/)
import { parseEventJson } from "../visionProvider";

const cases: [string, string][] = [
  ["Цэвэр JSON", '{"message_mn":"Таны урд ширээ байна.","event_type":"object","priority":"normal","direction":"front","distance_m":2,"confidence":0.9,"should_speak":true}'],
  ["Markdown fence", '```json\n{"message_mn":"Анхаар. Урд 1 метрт шат байна.","event_type":"hazard","priority":"critical","confidence":0.95,"should_speak":true}\n```'],
  ["Prose дундах JSON", 'Энд байна:\n{"message_mn":"5,000 төгрөг байна.","event_type":"money","priority":"normal","confidence":0.8,"should_speak":true}\nБаярлалаа.'],
  ["JSON биш, зүгээр текст", "Таны урд хаалга байна."],
  ["Аюул боловч should_speak=false (заавал хэлэх ёстой)", '{"message_mn":"Анхаар. Машин ойртож байна.","event_type":"hazard","should_speak":false,"confidence":0.9}'],
  ["Буруу enum утгууд", '{"message_mn":"Ямар нэг юм.","event_type":"banana","priority":"super","direction":"up","distance_m":-5,"confidence":42,"should_speak":true}'],
  ["Хоосон message", '{"message_mn":"","event_type":"object","should_speak":true}'],
  // Truncated JSON: happened for real when max_tokens was too low for a
  // reasoning model. Must never read raw JSON braces aloud to the user.
  ["Таслагдсан JSON (урт хэсэг сэргээнэ)", '{\n  "message_mn": "Таны урд ширээ байна, дээр нь аяга'],
  ["Таслагдсан JSON (богино — дуугарахгүй)", '{\n  "message_mn": "Дэлг'],
  ["Таслагдсан fence", '```json\n{"message_mn": "Анхаар. Урд шат'],
  // Spatial detail: diagonals, object list, and unit tolerance.
  [
    "Хазайсан чиглэл + objects жагсаалт",
    '{"message_mn":"Таны зүүн урд 2 метрт ширээ байна.","event_type":"object","direction":"front-left","distance_m":2,"objects":[{"name":"ширээ","direction":"front-left","distance_m":2},{"name":"сандал","direction":"right","distance_m":1.5}],"confidence":0.9,"should_speak":true}',
  ],
  [
    "Чиглэлийн өөр бичлэг (front_left / FRONT-RIGHT)",
    '{"message_mn":"Баруун урд хаалга байна.","direction":"FRONT_RIGHT","objects":[{"name":"хаалга","direction":"front_right","distance_m":3}],"should_speak":true}',
  ],
  [
    "Буруу зай (сөрөг, тэг, текст) → зайг хаяна, нэрийг үлдээнэ",
    '{"message_mn":"Ширээ байна.","distance_m":-3,"objects":[{"name":"ширээ","distance_m":0},{"name":"сандал","distance_m":"хол"},{"name":"","distance_m":2}],"should_speak":true}',
  ],
];

let pass = 0, fail = 0;
for (const [name, input] of cases) {
  const r = parseEventJson(input);
  console.log(`\n--- ${name} ---`);
  console.log(JSON.stringify(r));
  // Sanity invariants
  const okConf = r.confidence >= 0 && r.confidence <= 1;
  const okDist = r.distance === undefined || r.distance > 0;
  const okHazard = !(r.eventType === "hazard" && r.answer.length > 0) || r.shouldSpeak === true;
  const okEmpty = r.answer.length > 0 || r.shouldSpeak === false;
  // Never speak raw JSON/markdown syntax at the user.
  const okNoJson = !r.shouldSpeak || !/[{}]|"\s*:|```|\\n/.test(r.answer);
  // Every listed object must have a real name and, if present, a sane distance.
  const okObjects =
    r.objects === undefined ||
    r.objects.every((o) => o.name.length > 0 && (o.distance === undefined || o.distance > 0));
  if (okConf && okDist && okHazard && okEmpty && okNoJson && okObjects) { pass++; console.log("   ✅ invariants OK"); }
  else { fail++; console.log(`   ❌ conf=${okConf} dist=${okDist} hazard=${okHazard} empty=${okEmpty} noJson=${okNoJson} objects=${okObjects}`); }
}
console.log(`\n=== ${pass} passed, ${fail} failed ===`);
if (fail > 0) process.exit(1);
