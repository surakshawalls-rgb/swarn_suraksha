// Run after compiling panchang.ts into .test-build/astro. Outputs SQL to stdout only.
const { almanac } = require('../.test-build/astro/panchang.js');
const { sources } = require('../.test-build/astro/observances.js');
const text = (value) => "'" + value.replaceAll("'", "''") + "'";
const rows = [],
  records = [];
for (const year of Object.keys(sources)) {
  for (let ms = Date.UTC(+year, 0, 1); ms < Date.UTC(+year + 1, 0, 1); ms += 86400000) {
    const day = new Date(ms).toISOString().slice(0, 10);
    for (const f of almanac(day, 'New Delhi').festivals) {
      const source =
        f.kind === 'festival' ? 'panchang-ts@5.4.0' : f.kind === 'holiday' ? sources[year] : 'calendar-v1';
      records.push({
        observed_on: day,
        festival_key: f.key,
        name_hi: f.name,
        category: f.kind,
        details: f.info,
        source,
      });
      rows.push('(' + [day, f.key, f.name, f.kind, f.info, source].map(text).join(',') + ')');
    }
  }
}
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ reference_city: 'New Delhi', time_zone: 'Asia/Kolkata', records }, null, 2));
} else {
  console.log(
    'insert into public.ss_festival_calendar (observed_on,festival_key,name_hi,category,details,source) values\n' +
      rows.join(',\n') +
      ';',
  );
}
