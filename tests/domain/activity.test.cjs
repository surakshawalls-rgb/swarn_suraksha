const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const business = 'business-a',
  record = '12345678-1234-1234-1234-123456789abc';
const read = (name) => fs.readFileSync('src/app/features/' + name + '.ts', 'utf8');
const compile = (source) =>
  ts.transpile(source, { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS });
function target(params) {
  const route = { snapshot: { queryParamMap: new Map(Object.entries(params)) } };
  const lib = {};
  Function(
    'require',
    'exports',
    compile(read('dashboard/activity-target')),
  )(() => ({ inject: () => route }), lib);
  return lib.activityTarget();
}
test('activity links are workspace-specific, validated and consumed once', () => {
  const next = target({ business, record });
  assert.equal(next(business), record);
  assert.equal(next(business), null);
  assert.equal(target({})(business), null);
  assert.throws(() => target({ business, record })('business-b'));
  assert.throws(() => target({ business, record: 'not-an-id' })(business));
});
const tick = () => new Promise((resolve) => setImmediate(resolve));
// Run the actual component methods with a read-only Supabase double, without Angular DOM setup.
function fixture(name, table, scenario) {
  const src = read(name + '/' + name + '.component');
  const cls = src.match(/export class (\w+Component)/)[1];
  const js = compile(src.slice(src.indexOf('export class ' + cls)).replace('export class', 'class'));
  const {
    validateCustomerLedgerPage,
  } = require('../../.test-build/app/core/financial/customer-statement.js');
  const Component = Function(
    'revealPanel',
    'restoreTo',
    'validateCustomerLedgerPage',
    js + ';return ' + cls,
  )(
    () => {},
    () => {},
    validateCustomerLedgerPage,
  );
  const calls = [];
  const row = { id: record, customer_id: null, full_name: 'Alex', status: 'active' };
  const client = {
    from(t) {
      const where = {};
      const q = {
        select() {
          return this;
        },
        order() {
          return this;
        },
        range() {
          return this;
        },
        limit() {
          return this;
        },
        abortSignal() {
          return this;
        },
        in() {
          return this;
        },
        eq(k, v) {
          where[k] = v;
          return this;
        },
        maybeSingle() {
          calls.push({ t, where });
          return { data: scenario === 'missing' ? null : row };
        },
        then(resolve) {
          resolve({
            data: t === table ? [{ ...row, id: 'other' }, ...(scenario === 'listed' ? [row] : [])] : [],
          });
        },
      };
      return q;
    },
    rpc(method, args) {
      calls.push({ method, args });
      return { abortSignal: () => Promise.resolve({ error: { message: 'Simulated ledger failure' } }) };
    },
  };
  const vm = Object.assign(Object.create(Component.prototype), {
    service: { client },
    workspaceService: { client },
    workspace: { id: business },
    cdr: { markForCheck() {} },
    requestedRecord: target({ business, record }),
    market: { load: async () => null },
    requestId: 0,
    billHistoryRequest: 0,
    lines: [],
    names: new Map(),
    phones: new Map(),
    draft: {},
    filterPledges() {},
    closeAgreementPreview() {},
    collateralByPledge: new Map(),
    loadVersion: 0,
    detailVersion: 0,
    search: '',
    page: 0,
    pageSize: 25,
    loadRequestId: 0,
    statementRequestId: 0,
    statementPageSize: 20,
  });
  return { vm, calls, client };
}
test('Khata shows a reconciled customer ledger and drops the previous balance when a page is invalid', async () => {
  const { vm, client } = fixture('customers', 'customers', 'listed');
  const page = {
    totals: { opening_balance: '0.00', debits: '85.00', credits: '20.00', closing_balance: '65.00' },
    page_opening_balance: '0.00',
    total_count: 2,
    rows: [
      { debit: '85.00', credit: '0.00', running_balance: '85.00' },
      { debit: '0.00', credit: '20.00', running_balance: '65.00' },
    ],
  };
  client.rpc = () => ({ abortSignal: async () => ({ data: page }) });
  await vm.openStatement({ id: record });
  assert.equal(vm.statementError, '');
  assert.equal(vm.statementTotals.closing_balance, '65.00');
  page.rows[0].running_balance = '95.00';
  await vm.openStatement({ id: record });
  assert.match(vm.statementError, /reconcile/);
  assert.equal(vm.statementTotals, null);
});
test('Billing loads previous invoices for the linked customer and closes on a second click', async () => {
  const { vm, client } = fixture('sales', 'ss_sales', 'listed');
  const filters = {};
  client.from = (table) => ({
    select() {
      return this;
    },
    eq(k, v) {
      filters[k] = v;
      return this;
    },
    lt() {
      return this;
    },
    order() {
      return this;
    },
    limit() {
      return { data: [] };
    },
  });
  const sale = { id: record, customer_id: 'customer-id', created_at: '2026-12-19' };
  await vm.toggleBillDetails(sale);
  assert.deepEqual(filters, { business_id: business, customer_id: sale.customer_id });
  assert.equal(vm.billHistoryError, '');
  await vm.toggleBillDetails(sale);
  assert.equal(vm.detailsSaleId, null);
});
for (const [name, table] of [
  ['sales', 'ss_sales'],
  ['girvi', 'ss_girvi'],
  ['customers', 'customers'],
]) {
  for (const scenario of ['listed', 'off-page', 'missing']) {
    test(name + ' / ' + scenario, async () => {
      const { vm, calls } = fixture(name, table, scenario);
      await vm.load();
      await tick();
      const selected = vm.detailsSaleId || vm.selected?.id || vm.statementCustomer?.id;
      const err = vm.errorMessage || vm.error || '';
      if (scenario !== 'listed')
        assert.deepEqual(calls[0], { t: table, where: { business_id: business, id: record } }, err);
      if (scenario === 'missing') {
        assert.ok(!selected);
        assert.match(err, /no longer available/);
        return;
      }
      assert.equal(selected, record, err);
      if (name === 'sales') assert.equal(vm.openBillId, record);
      if (name === 'customers') {
        const rpc = calls.find((c) => c.method === 'ss_customer_ledger_page');
        assert.equal(rpc.args.p_business_id, business);
        assert.equal(rpc.args.p_customer_id, record);
        assert.match(vm.statementError, /Simulated ledger failure/);
      }
    });
  }
}
test('Girvi ignores stale payment responses after opening another pledge', async () => {
  const { vm, client } = fixture('girvi', 'ss_girvi', 'listed');
  let release;
  const delayed = new Promise((resolve) => (release = resolve));
  client.from = () => ({
    select() {
      return this;
    },
    eq(k, v) {
      if (k === 'girvi_id') this.id = v;
      return this;
    },
    order() {
      return this.id === 'old' ? delayed : { data: [{ id: 'new' }] };
    },
  });
  const old = vm.open({ id: 'old' });
  await vm.open({ id: 'new' });
  release({ data: [{ id: 'old' }] });
  await old;
  assert.equal(vm.payments[0].id, 'new');
  assert.equal(vm.topUps[0].id, 'new');
});
