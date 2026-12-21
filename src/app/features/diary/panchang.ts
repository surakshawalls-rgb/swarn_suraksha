import { getDailyPanchang, getSiderealMoonLongitude } from 'panchang-ts';
import { cities, holidays, hindi, meaning, Festival } from './observances';
const names = (s: string) => s.split(' ');
const tithi = names(
  'प्रतिपदा द्वितीया तृतीया चतुर्थी पंचमी षष्ठी सप्तमी अष्टमी नवमी दशमी एकादशी द्वादशी त्रयोदशी चतुर्दशी पूर्णिमा',
);
const stars = names(
  'अश्विनी भरणी कृत्तिका रोहिणी मृगशिरा आर्द्रा पुनर्वसु पुष्य आश्लेषा मघा पूर्वाफाल्गुनी उत्तराफाल्गुनी हस्त चित्रा स्वाति विशाखा अनुराधा ज्येष्ठा मूल पूर्वाषाढ़ा उत्तराषाढ़ा श्रवण धनिष्ठा शतभिषा पूर्वाभाद्रपद उत्तराभाद्रपद रेवती',
);
const yogas = names(
  'विष्कम्भ प्रीति आयुष्मान सौभाग्य शोभन अतिगण्ड सुकर्मा धृति शूल गण्ड वृद्धि ध्रुव व्याघात हर्षण वज्र सिद्धि व्यतीपात वरीयान परिघ शिव सिद्ध साध्य शुभ शुक्ल ब्रह्म इन्द्र वैधृति',
);
const months = names('चैत्र वैशाख ज्येष्ठ आषाढ़ श्रावण भाद्रपद आश्विन कार्तिक मार्गशीर्ष पौष माघ फाल्गुन');
const signs = names('मेष वृषभ मिथुन कर्क सिंह कन्या तुला वृश्चिक धनु मकर कुम्भ मीन');
const karanas = names('बव बालव कौलव तैतिल गर वणिज विष्टि');
const dayMs = 86400000;
const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
const clock = (date: Date | null | undefined) => (date ? fmt.format(date).slice(-5) : '—');
const active = (ms: number) => getSiderealMoonLongitude(new Date(ms), 'lahiri') >= 300;
// The Moon crosses 300 degrees (Aquarius) and then 0 degrees (Aries).
// Check both ends of the civil day, including partial first and last days.
function transition(lo: number, hi: number) {
  const before = active(lo);
  while (hi - lo > 1000) {
    const mid = Math.floor((lo + hi) / 2);
    if (active(mid) === before) lo = mid;
    else hi = mid;
  }
  return new Date(Math.round(hi / 60000) * 60000);
}
export function panchak(day: string) {
  const start = Date.parse(day + 'T00:00:00+05:30');
  const anchor = active(start) ? start : start + dayMs - 1;
  if (!active(anchor)) return null;
  let lo = anchor,
    hi = anchor;
  for (let i = 0; i < 7 && active(lo); i++) lo -= dayMs;
  for (let i = 0; i < 7 && active(hi); i++) hi += dayMs;
  const from = transition(lo, anchor),
    to = transition(anchor, hi);
  return { from: fmt.format(from), to: fmt.format(to) };
}
export function almanac(day: string, city: string) {
  const [latitude, longitude] = cities[city];
  const d = getDailyPanchang(new Date(day + 'T12:00:00+05:30'), { latitude, longitude }, { timezone: 330 });
  if (!d) throw Error('No sunrise');
  const festivals: Festival[] = holidays(day);
  for (const f of d.festivals) {
    if (festivals.some((e) => e.key === f.key)) continue;
    festivals.push({
      key: f.key,
      name: hindi[f.key] || f.name,
      kind: 'festival',
      info: meaning[f.key] || f.description || 'स्थानीय पंचांग',
    });
  }
  const a = d.angas,
    c = d.calendar,
    k = a.karanas[0].index;
  const span = (v: { start: Date; end: Date }) => clock(v.start) + ' – ' + clock(v.end);
  const title = (index: number) => (index === 29 ? 'अमावस्या' : tithi[index % 15]);
  const lunar = a.tithis.map((t) => (t.index < 15 ? 'शुक्ल ' : 'कृष्ण ') + title(t.index)).join(' → ');
  const rows = [
    [
      'मास',
      (c.chandramasa.isAdhika ? 'अधिक ' : '') +
        months[c.chandramasa.purnimantaIndex] +
        ' · विक्रम संवत ' +
        c.samvat.vikramSamvat,
    ],
    ['पक्ष और तिथि', lunar],
    ['नक्षत्र', a.nakshatras.map((n) => stars[n.index]).join(' → ')],
    ['योग', a.yogas.map((y) => yogas[y.index]).join(' → ')],
    ['करण', k === 0 ? 'किंस्तुघ्न' : k >= 57 ? ['शकुनि', 'चतुष्पद', 'नाग'][k - 57] : karanas[(k - 1) % 7]],
    ['चन्द्र राशि', signs[d.moon.rashi.index]],
    ['सूर्योदय / सूर्यास्त', clock(d.sun.rise) + ' / ' + clock(d.sun.set)],
    ['चन्द्रोदय / चन्द्रास्त', clock(d.moon.rise) + ' / ' + clock(d.moon.set)],
    ['राहुकाल', span(d.inauspicious.rahuKalam)],
    ['यमगण्ड', span(d.inauspicious.yamaganda)],
    ['गुलिक काल', span(d.inauspicious.gulikaKalam)],
  ];
  return { festivals, rows, panchak: panchak(day), short: title(a.tithis[0].index) };
}
export type Almanac = ReturnType<typeof almanac>;
