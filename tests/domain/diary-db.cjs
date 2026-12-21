// Run with NODE_PATH pointing to a test installation of @electric-sql/pglite.
const { PGlite } = require('@electric-sql/pglite');
const { readFileSync } = require('node:fs');
const test = require('node:test');
const assert = require('node:assert/strict');
test('diary isolation, revocation, versioning and replay', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const id = (n) => "'00000000-0000-4000-8000-" + String(n).padStart(12, '0') + "'";
  const user = (n) => db.exec('set role authenticated; set test.uid=' + id(n));
  await db.exec(`
 create role authenticated; create role anon;
 create schema auth; grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key);
 create table business_profiles(id uuid primary key,business_name text default 'Test shop');
 insert into auth.users values (${id(1)}),(${id(2)}),(${id(3)});
 insert into business_profiles(id) values (${id(4)}),(${id(5)});
 create function auth.uid() returns uuid language sql as $$select current_setting('test.uid')::uuid$$;
 create table members(uid uuid,bid uuid,role text);
 insert into members values (${id(1)},${id(4)},'staff'),(${id(2)},${id(4)},'admin'),(${id(3)},${id(5)},'owner');
 create function has_business_role(uuid,text[]) returns boolean language sql security definer as $$
 select exists(select from public.members where uid=auth.uid() and bid=$1 and role=any($2))$$;
 create function is_business_member(uuid) returns boolean language sql as $$
 select public.has_business_role($1,array['staff','admin','owner'])$$;`);
  await db.exec(readFileSync('supabase/migrations/038_smart_diary.sql', 'utf8'));
  await db.exec(`create schema storage;
 create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(bucket_id text,name text);
 alter table storage.objects enable row level security;
 grant usage on schema storage to authenticated;
 grant select,insert,delete on storage.objects to authenticated;`);
  await db.exec(readFileSync('supabase/migrations/039_diary_audio.sql', 'utf8'));
  await db.exec(`create table customers(id uuid primary key,business_id uuid,full_name text);
 insert into customers values(${id(40)},${id(4)},'Test');
 create function ss_customer_ledger_page(uuid,uuid,date,date,integer,integer) returns jsonb language sql as $$
 select jsonb_build_object('totals',jsonb_build_object('closing_balance',current_setting('test.balance')))
 from public.customers where business_id=$1 and id=$2 $$;`);
  await db.exec(readFileSync('supabase/migrations/040_collection_followups.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/041_estimates.sql', 'utf8'));
  await db.exec(`create table ss_sales(id uuid primary key,business_id uuid,idempotency_key uuid,subtotal numeric);
 create table ss_metal_rate_snapshots(id uuid,business_id uuid,shop_sell_rate numeric);
 insert into ss_metal_rate_snapshots values(${id(61)},${id(4)},8000),(${id(62)},${id(4)},100);
 create function ss_post_sale_with_exchange(uuid,uuid,uuid,jsonb,jsonb,jsonb,text,text) returns uuid language sql as $$
 insert into public.ss_sales values($3,$1,$3,current_setting('test.total')::numeric) returning id $$;`);
  await db.exec(readFileSync('supabase/migrations/042_estimate_conversion.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/043_festival_calendar.sql', 'utf8'));
  const save = async (n, b, v, m, actor = 'auth.uid()') =>
    (
      await db.query(
        `select (ss_save_diary(${id(n)},${b ? id(b) : 'null'},'{"format":1,"folder":"notes","blocks":[]}',${v},${id(m)},${actor})).version`,
      )
    ).rows[0].version;
  const count = async () => (await db.query('select * from ss_diary')).rows.length;
  await user(1);
  const festivals=()=>db.query('select * from ss_festival_calendar');
  const catalog=(await festivals()).rows;
  assert.ok(catalog.length>500);
  assert.equal(catalog.filter(f=>f.category==='holiday').length,34);
  assert.equal(catalog.filter(f=>f.name_hi==='दीपावली').length,2);
  await assert.rejects(db.exec('delete from ss_festival_calendar'),/permission denied/);
  await assert.rejects(save(6, 0, 0, 10, id(2)));
  const quote = {
    customer: '',
    terms: '',
    valid: '2099-01-01',
    gst: '3',
    lines: [
      { description: 'Ring', metal: 'gold', purity: '22K', grams: '2', rate: '8000', making: '10' },
      { description: 'Coin', metal: 'silver', purity: '999', grams: '10', rate: '100', making: '0' },
    ],
  };
  const { calculate } = require('../../.test-build/diary/features/quotations/estimate.js');
  const total = calculate(quote).total;
  assert.equal(total, '19158.00');
  const finalize = (amount) =>
    db.exec(`select ss_finalize_estimate(${id(55)},${id(4)},null,'${JSON.stringify(quote)}',${amount})`);
  await assert.rejects(finalize('1'), /total mismatch/);
  await finalize(total);
  await finalize(total);
  await db.exec(`select ss_accept_estimate(${id(55)},${id(4)})`);
  assert.equal((await db.query('select * from ss_estimates')).rows.length, 1);
  await assert.rejects(db.exec('update ss_estimates set total=1'));
  const follow = () => db.exec(`select ss_follow_up(${id(4)},${id(40)},'2026-12-25')`);
  const agenda = async (amount) => {
    await db.exec("set test.balance='" + amount + "'");
    return (await db.query(`select balance from ss_follow_up_agenda(${id(4)},'2026-12-25')`)).rows;
  };
  await agenda(25000);
  await follow();
  await follow();
  assert.deepEqual(await agenda(15000), [{ balance: '15000' }]);
  assert.deepEqual(await agenda(0), []);
  await assert.rejects(follow());
  assert.deepEqual(await agenda(25000), [{ balance: '25000' }]);
  assert.equal(await save(6, 0, 0, 10), 1);
  assert.equal(await save(6, 0, 0, 10), 1);
  assert.equal(await save(6, 0, 1, 11), 2);
  await assert.rejects(save(6, 0, 1, 12), /diary_conflict/);
  await save(7, 4, 0, 13);
  const action = async (op) =>
    (await db.query(`select ss_audio_action(${id(6)},${id(25)},'${op}','webm') as path`)).rows[0].path;
  const path = await action('reserve');
  await assert.rejects(action('confirm'));
  const upload = (name) => db.exec(`insert into storage.objects values('ss-diary-audio','${name}')`);
  await assert.rejects(upload('forged'));
  await upload(path);
  await action('confirm');
  await assert.rejects(action('forget'));
  assert.equal((await db.query('select * from storage.objects')).rows.length, 1);
  await assert.rejects(save(8, 5, 0, 14), /insufficient_privilege|permission denied/);
  await assert.rejects(db.exec('delete from ss_diary'), /permission denied/);
  await user(2);
  const lines = quote.lines.map((l, i) => ({
    metal: l.metal,
    purity: l.purity,
    item_description: l.description,
    net_weight_g: l.grams,
    making_charge_percent: l.making,
    gst_percent: quote.gst,
    rate_snapshot_id: id(61 + i).slice(1, -1),
  }));
  const convert = (k) =>
    db.exec(
      `select ss_convert_estimate(${id(55)},${id(4)},null,${id(k)},'${JSON.stringify(lines)}','[]','[]','none',null)`,
    );
  await db.exec("set test.total='1'");
  await assert.rejects(convert(65), /total mismatch/);
  await db.exec("set test.total='19158'");
  await convert(65);
  await convert(65);
  await assert.rejects(convert(66), /already converted/);
  await db.exec('reset role');
  assert.equal((await db.query('select * from ss_sales')).rows.length, 1);
  await user(2);
  await assert.rejects(action('reserve'));
  assert.equal((await db.query('select * from storage.objects')).rows.length, 0);
  assert.equal(await count(), 1);
  await assert.rejects(save(6, 0, 2, 15));
  await assert.rejects(save(6, 4, 2, 16));
  assert.equal(await save(7, 4, 1, 17), 2);
  await save(8, 4, 0, 18);
  await user(1);
  await assert.rejects(save(8, 4, 1, 19));
  await user(3);
  assert.equal((await db.query('select * from ss_estimates')).rows.length, 0);
  await assert.rejects(finalize(total));
  await assert.rejects(follow());
  await assert.rejects(agenda(15000));
  assert.equal(await count(), 0);
  await db.exec('reset role; delete from members');
  await user(1);
  assert.equal(await count(), 1);
  await assert.rejects(save(7, 4, 2, 20));
  await db.exec('set role anon');
  await assert.rejects(festivals(),/permission denied/);
  await assert.rejects(count(), /permission denied/);
  await assert.rejects(save(9, 0, 0, 21), /permission denied/);
});
