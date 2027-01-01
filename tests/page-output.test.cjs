const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

// Actual application functions and event callbacks; DOM and browser I/O are small
// stand-ins. Most fixtures exercise batch decoding; the Apache decimal gold
// fixture below also exercises complete IPC container parsing.
const target = process.env.ARROW_TEST_HTML || 'src/index.template.html';
let html = fs.readFileSync(path.resolve(__dirname, '..', target), 'utf8');
if (html.includes('id="self-extract-payload"')) {
  const payload = html.match(/<script id="self-extract-payload" type="application\/octet-stream">([\s\S]*?)<\/script>/)[1];
  html = zlib.gunzipSync(Buffer.from(payload.replace(/\s/g, ''), 'base64')).toString('utf8');
}
function harness() {
  const elements = new Map(), writes = [], downloads = [], pendingClipboard = [];
  let clipboardDeferred = false;
  function element(tag = 'div') {
    const classes = new Set();
    return { tag, value: '', disabled: false, hidden: false, textContent: '', innerHTML: '', style: {}, dataset: {}, children: [], listeners: {}, attributes: {},
      classList: { add(c) { classes.add(c); }, remove(c) { classes.delete(c); }, toggle(c, flag) { if (flag ?? !classes.has(c)) classes.add(c); else classes.delete(c); }, contains(c) { return classes.has(c); } },
      addEventListener(type, fn) { this.listeners[type] = fn; }, setAttribute(name, value) { this.attributes[name] = String(value); },
      focus() { document.activeElement = this; },
      closest() { return null; },
      querySelector(selector) { const index = selector.match(/^\[data-sort-index="(\d+)"\]$/)?.[1]; return this.children.find(child => child.dataset?.sortIndex === index) || this.children.map(child => child.querySelector?.(selector)).find(Boolean) || null; },
      append(...children) { this.children.push(...children); }, replaceChildren(...children) { this.children = children; },
      click() { if (this.tag === 'a') downloads.push({ name: this.download, url: this.href }); },
      showModal() { this.open = true; }, close() { this.open = false; },
      getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 100 }; }, remove() {}, select() {}
    };
  }
  const document = {
    body: element('body'), documentElement: {},
    querySelector(s) { if (!elements.has(s)) elements.set(s, element(s)); return elements.get(s); },
    querySelectorAll(s) {
      if (s === '#columnsList input') return this.querySelector('#columnsList').children.map(label => label.children[0]);
      if (s === '[data-i18n]') return [...elements.values()].filter(el => el.dataset.i18n);
      return [];
    },
    createElement: element, addEventListener() {}
  };
  const context = { console, document, window: { addEventListener() {}, scrollTo() {} }, navigator: { language: 'en', clipboard: { writeText(text) { writes.push(text); if (clipboardDeferred) { const d = deferred(); pendingClipboard.push(d); return d.promise; } return Promise.resolve(); } } }, localStorage: { getItem() { return null; }, setItem() {} }, TextDecoder, TextEncoder, Uint8Array, ArrayBuffer, DataView, Map, Set, Date, Blob, URL: { createObjectURL(blob) { downloads.push({ blob }); return 'blob:synthetic'; }, revokeObjectURL() {} }, setTimeout(callback, delay) { if (delay === 0) queueMicrotask(callback); return 1; }, clearTimeout() {}, APP_CONFIG: { slug: 'arrow-viewer', name: 'Arrow Viewer', nameJa: 'Arrow Viewer', version: '1.0.0' } };
  vm.createContext(context);
  const begin = html.indexOf('      const $=s=>'), end = html.indexOf('    })();', begin);
  assert.ok(begin > 0 && end > begin, 'application closure exists');
  vm.runInContext(html.slice(begin, end) + '\n globalThis.api={state,sortedRows,buildFileState,readPage,buildCurrentCsv,copyCsv,downloadCsv,prettyValue,cellText,decodeBatchColumns,renderData,renderActive,rootFields,closeFile,activateFile,inspectFile,openCell,readFrame,setMessageParser(fn){parseMessage=fn;},setHeaderDetector(fn){detectContainer=fn;}};', context);
  const api = context.api;
  const get = s => document.querySelector(s);
  function mount(fileState) { api.state.files.push(fileState); api.state.activeId = fileState.id; api.renderActive(); return fileState; }
  function fixture(name = 'fictional.arrow', values = [101, 202]) {
    const reads = [];
    const file = { name, size: 204, lastModified: 0, slice(start) { const wait = deferred(); reads.push({ start, ...wait }); return { arrayBuffer: () => wait.promise }; } };
    const state = api.buildFileState(file);
    const field = { name: 'value', nullable: false, type: { id: 2, name: 'int', bitWidth: 32, signed: true }, children: [] };
    state.header = { schema: { fields: [field], endianness: 0, metadata: new Map(), features: [] }, dictionaries: [], batches: values.map((_, i) => ({ index: i, bodyStart: 100 + i * 100, bodyLength: 4, rowStart: i, rowEnd: i + 1, batch: { length: 1, nodes: [{ length: 1, nullCount: 0 }], buffers: [{ offset: 0, length: 0 }, { offset: 0, length: 4 }], compression: null } })) };
    state.fields = api.rootFields(state.header.schema); state.totalRows = values.length; state.pageSize = 1; state.inspection = 'ready'; mount(state);
    return { state, reads };
  }
  async function start(f, page) { f.state.page = page; const promise = api.readPage(f.state); await tick(); return { promise, read: f.reads.at(-1) }; }
  const click = s => get(s).listeners.click();
  return { api, get, document, writes, downloads, pendingClipboard, deferClipboard() { clipboardDeferred = true; }, fixture, mount, start, click };
}
function deferred() { let resolve, reject; const promise = new Promise((r, j) => { resolve = r; reject = j; }); return { promise, resolve, reject }; }
function intBody(n) { const b = new ArrayBuffer(4); new DataView(b).setInt32(0, n, true); return b; }
async function tick() { for (let i = 0; i < 6; i++) await Promise.resolve(); }
async function complete(read, value) { read.read.resolve(intBody(value)); await read.promise; }
function assertDisabled(h, disabled) { assert.equal(h.get('#copyCsvButton').disabled, disabled); assert.equal(h.get('#downloadCsvButton').disabled, disabled); }
async function noExports(h) { const writes = h.writes.length, downloads = h.downloads.length; await h.click('#copyCsvButton'); h.click('#downloadCsvButton'); assert.equal(h.writes.length, writes); assert.equal(h.downloads.length, downloads); }

for (const oldOutcome of ['success', 'failure']) {
  for (const oldFirst of [false, true]) {
    test(`old ${oldOutcome} ${oldFirst ? 'before' : 'after'} latest read cannot replace rows, error, or loading`, async () => {
      const h = harness(), f = h.fixture(); const old = await h.start(f, 1), latest = await h.start(f, 2);
      async function settleOld() { if (oldOutcome === 'success') old.read.resolve(intBody(101)); else old.read.reject(new Error('obsolete')); await old.promise; }
      if (oldFirst) { await settleOld(); assert.equal(f.state.loading, true); assert.equal(f.state.rows.length, 0); assert.equal(f.state.error, ''); assertDisabled(h, true); }
      await complete(latest, 202);
      if (!oldFirst) await settleOld();
      assert.equal(f.state.loading, false); assert.equal(f.state.error, ''); assert.equal(f.state.rows[0].recordNumber, 2); assert.equal(f.state.rows[0].value.value, 202); assertDisabled(h, false);
      await h.click('#copyCsvButton'); assert.equal(h.writes[0], '__record,value\r\n2,202');
    });
  }
}
test('pending and failed pages block both actual CSV callbacks and clear previous rows; retry succeeds', async () => {
  const h = harness(), f = h.fixture(); await complete(await h.start(f, 1), 101);
  const next = await h.start(f, 2); assertDisabled(h, true); assert.equal(f.state.rows.length, 0); await noExports(h);
  next.read.reject(new Error('ordinary read failure')); await next.promise;
  assert.equal(f.state.error, 'ordinary read failure'); assertDisabled(h, true); await noExports(h);
  const retry = await h.start(f, 2); assert.equal(f.state.error, ''); await complete(retry, 202); assertDisabled(h, false);
  await h.click('#copyCsvButton'); assert.equal(h.writes.at(-1), '__record,value\r\n2,202');
});
test('obsolete successful read cannot erase the latest page error', async () => {
  const h = harness(), f = h.fixture(); const old = await h.start(f, 1), latest = await h.start(f, 2);
  latest.read.reject(new Error('latest failure')); await latest.promise; await complete(old, 101);
  assert.equal(f.state.error, 'latest failure'); assert.equal(f.state.rows.length, 0); assertDisabled(h, true); await noExports(h);
});
test('page-size event owns its request even when old page number is the same', async () => {
  const h = harness(), f = h.fixture(); const old = await h.start(f, 1);
  const next = h.get('#pageSizeSelect').listeners.change({ target: { value: '2' } }); await tick();
  const newer = f.reads.at(-1); await complete(old, 101); assert.equal(f.state.loading, true);
  newer.resolve(intBody(303)); await tick(); f.reads.at(-1).resolve(intBody(404)); await next;
  assert.deepEqual(Array.from(f.state.rows, row => row.value.value), [303, 404]); assertDisabled(h, false);
});
test('selection mismatch cannot export a previously committed page even before another read starts', async () => {
  const h = harness(), f = h.fixture(); await complete(await h.start(f, 1), 101); f.state.page = 2; h.api.renderData(f.state); assertDisabled(h, true); await noExports(h);
});
test('background file read commits only to its file and does not change active tab or export', async () => {
  const h = harness(), a = h.fixture('a.arrow'); const pending = await h.start(a, 1); const b = h.fixture('b.arrow'); await complete(await h.start(b, 2), 222);
  const status = h.get('#statusBanner').textContent; await complete(pending, 111);
  assert.equal(h.api.state.activeId, b.state.id); assert.equal(h.get('#statusBanner').textContent, status); assert.equal(h.get('#outputFilename').value, 'b-preview');
  await h.click('#copyCsvButton'); assert.equal(h.writes.at(-1), '__record,value\r\n2,222');
  h.api.activateFile(a.state.id); await h.click('#copyCsvButton'); assert.equal(h.writes.at(-1), '__record,value\r\n1,111');
});
for (const outcome of ['success', 'failure']) test(`closing a file invalidates its pending ${outcome} and cache writes`, async () => {
  const h = harness(), f = h.fixture(); const pending = await h.start(f, 1); h.api.closeFile(f.state.id);
  if (outcome === 'success') pending.read.resolve(intBody(101)); else pending.read.reject(new Error('closed file'));
  await pending.promise; assert.equal(f.state.rows.length, 0); assert.equal(f.state.error, ''); assert.equal(f.state.loading, false); assert.equal(f.state.batchCache.size, 0); assert.equal(h.api.state.files.length, 0); assertDisabled(h, true); await noExports(h);
});
test('closed inspection cannot publish a late failure', async () => {
  const h = harness(), wait = deferred(); const state = h.mount(h.api.buildFileState({ name: 'pending.arrow', size: 64, slice() { return { arrayBuffer: () => wait.promise }; } }));
  const inspect = h.api.inspectFile(state); h.api.closeFile(state.id); const phase = state.inspection;
  wait.reject(new Error('closed inspection')); await inspect; assert.equal(state.error, ''); assert.equal(state.inspection, phase); assert.equal(h.get('#statusBanner').textContent, '');
});
test('valid empty page exports headers and is not reread on tab activation', async () => {
  const h = harness(), f = h.fixture('empty.arrow', []); await h.api.readPage(f.state); assert.equal(f.state.rows.length, 0); assertDisabled(h, false);
  const generation = f.state.readGeneration; h.api.activateFile(f.state.id); await tick(); assert.equal(f.state.readGeneration, generation);
  await h.click('#copyCsvButton'); assert.equal(h.writes.at(-1), '__record,value'); h.click('#downloadCsvButton'); assert.equal(await h.downloads.find(x => x.blob).blob.text(), '__record,value');
});
for (const inspection of ['pending', 'reading', 'error']) test(`schema copy without a header is disabled and safe during ${inspection}`, async () => {
  const h = harness(); const state = h.mount(h.api.buildFileState({ name: 'waiting.arrow' })); state.inspection = inspection; h.api.renderActive();
  assert.equal(h.get('#copySchemaButton').disabled, true); await h.click('#copySchemaButton'); assert.equal(h.writes.length, 0); assertDisabled(h, true); await noExports(h);
});
test('schema copy works as soon as a valid header exists, including a pending or failed row read', async () => {
  const h = harness(), f = h.fixture(); f.state.inspection = 'reading'; const pending = await h.start(f, 1);
  assert.equal(h.get('#copySchemaButton').disabled, false); await h.click('#copySchemaButton'); assert.equal(JSON.parse(h.writes.at(-1)).fields[0].name, 'value');
  pending.read.reject(new Error('body error')); await pending.promise; await h.click('#copySchemaButton'); assert.equal(JSON.parse(h.writes.at(-1)).fields[0].name, 'value');
});
test('copy completion from a previous page does not announce success for the current page', async () => {
  const h = harness(), f = h.fixture(); await complete(await h.start(f, 1), 101); h.deferClipboard(); const copy = h.click('#copyCsvButton');
  const next = await h.start(f, 2); h.pendingClipboard[0].resolve(); await copy; assert.equal(h.get('#appToastMessage').textContent, ''); await complete(next, 202);
});
function binaryValue(api) {
  const bytes = Uint8Array.from({ length: 100 }, (_, i) => i), body = new Uint8Array(108); new DataView(body.buffer).setInt32(4, 100, true); body.set(bytes, 8);
  return api.decodeBatchColumns([{ name: 'payload', type: { id: 4, name: 'binary' }, children: [] }], { length: 1, nodes: [{ length: 1, nullCount: 0 }], buffers: [{ offset: 0, length: 0 }, { offset: 0, length: 8 }, { offset: 8, length: 100 }], compression: null }, body, new Map()).get('payload')[0];
}
function hex(bytes) { return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(' '); }
test('decoded binary exports every byte while the table preview remains compact', async () => {
  const h = harness(), f = h.fixture(); await complete(await h.start(f, 1), 101); const bytes = binaryValue(h.api); f.state.rows[0].value.value = bytes;
  assert.equal(bytes.length, 100); assert.match(h.api.cellText(bytes), /1e 1f … \(100 bytes\)$/); assert.equal(h.api.prettyValue(bytes), hex(bytes));
  await h.click('#copyCsvButton'); assert.equal(h.writes.at(-1), '__record,value\r\n1,' + hex(bytes)); h.click('#downloadCsvButton'); assert.equal(await h.downloads.find(x => x.blob).blob.text(), h.writes.at(-1));
  h.api.openCell(f.state.rows[0], 'value', bytes); assert.equal(h.get('#cellValue').textContent, hex(bytes)); await h.click('#copyCellButton'); assert.equal(h.writes.at(-1), hex(bytes));
});
test('nested binary and BigInt are complete in CSV, expanded records, inspector, and clipboard', async () => {
  const h = harness(), f = h.fixture(); await complete(await h.start(f, 1), 101); const bytes = binaryValue(h.api), value = { list: [{ bytes, large: 9007199254740993n }], map: new Map([['payload', bytes]]) }; f.state.rows[0].value.value = value;
  const expected = { list: [{ bytes: hex(bytes), large: '9007199254740993' }], map: { payload: hex(bytes) } };
  assert.deepEqual(JSON.parse(h.api.prettyValue(value)), expected); assert.match(h.api.cellText(value), /… \(100 bytes\)/);
  const csvField = JSON.stringify(expected); await h.click('#copyCsvButton'); assert.equal(h.writes.at(-1), '__record,value\r\n1,"' + csvField.replaceAll('"', '""') + '"');
  h.api.openCell(f.state.rows[0], 'value', value); await h.click('#copyCellButton'); assert.deepEqual(JSON.parse(h.writes.at(-1)), expected);
  f.state.viewMode = 'record'; h.api.renderData(f.state); const pre = h.get('#recordList').children[0].children[1]; assert.deepEqual(JSON.parse(pre.textContent).value, expected);
});
test('CSV retains quoting, visible-column order, sort, null, Unicode, and edited filenames per tab', async () => {
  const h = harness(), f = h.fixture('source.arrow'); await complete(await h.start(f, 1), 101);
  f.state.fields = [{ index: 0, name: 'text' }, { index: 1, name: 'hidden' }, { index: 2, name: 'number' }]; f.state.hiddenFields.add(1); f.state.sort = { field: f.state.fields[2], dir: 1 };
  f.state.rows = [{ recordNumber: 1, value: { text: '日本語, "quoted"\nnext', hidden: 'secret-column', number: 2n } }, { recordNumber: 2, value: { text: null, hidden: 'hidden', number: 1n } }];
  h.get('#outputFilename').value = 'Edited/name.csv'; h.get('#outputFilename').listeners.input({ target: h.get('#outputFilename') });
  await h.click('#copyCsvButton'); assert.equal(h.writes.at(-1), '__record,text,number\r\n2,null,1\r\n1,"日本語, ""quoted""\nnext",2'); h.click('#downloadCsvButton'); assert.equal(h.downloads.at(-1).name, 'Edited-name.csv');
  const b = h.fixture('second.arrow'); await complete(await h.start(b, 1), 333); h.api.activateFile(f.state.id); assert.equal(h.get('#outputFilename').value, 'Edited-name');
});
test('obsolete page completion cannot evict newer cached batches', async () => {
  const h = harness(), f = h.fixture('cache.arrow', [101, 202, 303]);
  const old = await h.start(f, 1); await complete(await h.start(f, 2), 202); await complete(await h.start(f, 3), 303);
  assert.deepEqual(Array.from(f.state.batchCacheOrder), [1, 2]); await complete(old, 101);
  assert.deepEqual(Array.from(f.state.batchCacheOrder), [1, 2]); assert.deepEqual(Array.from(f.state.batchCache.keys()), [1, 2]);
});
test('obsolete dictionary load cannot start another body read or commit dictionaries', async () => {
  const h = harness(), f = h.fixture(); const field = f.state.header.schema.fields[0]; field.dictionary = { id: '7', indexType: field.type }; const batch = f.state.header.batches[0].batch;
  f.state.header.dictionaries = [{ id: '7', bodyStart: 10, bodyLength: 4, batch }];
  const old = await h.start(f, 1), latest = await h.start(f, 2); assert.equal(f.reads.length, 2);
  old.read.resolve(intBody(101)); await tick(); assert.equal(f.state.dictionariesLoaded, false); assert.equal(f.state.dictionaries.size, 0); assert.equal(f.reads.length, 2); await old.promise;
  latest.read.resolve(intBody(202)); await tick(); assert.equal(f.reads.at(-1).start, 200); f.reads.at(-1).resolve(intBody(0)); await latest.promise;
  assert.equal(f.state.rows[0].value.value, 202);
});
// Header detection is stubbed only for lifecycle ordering; the parser is unchanged
// and complete IPC import is deliberately outside this source-only test claim.
for (const outcome of ['success', 'failure']) test(`header inspection does not hide newer page ${outcome} behind an obsolete initial read`, async () => {
  const h = harness(), f = h.fixture(), header = f.state.header; header.totalRows = 2; h.api.setHeaderDetector(async () => header);
  const initial = h.api.inspectFile(f.state); await tick(); const old = f.reads[0]; const latest = await h.start(f, 2);
  if (outcome === 'success') await complete(latest, 202); else { latest.read.reject(new Error('latest read failed')); await latest.promise; }
  assert.equal(f.state.inspection, 'ready'); assert.equal(h.get('#copySchemaButton').disabled, false);
  if (outcome === 'success') assert.equal(h.get('#statusBanner').textContent, 'Ready.'); else assert.match(h.get('#statusBanner').textContent, /latest read failed/);
  const status = h.get('#statusBanner').textContent; old.resolve(intBody(101)); await initial; assert.equal(h.get('#statusBanner').textContent, status);
});
test('closing during header inspection prevents a late header success from starting row reads', async () => {
  const h = harness(), f = h.fixture(), header = f.state.header, wait = deferred(); header.totalRows = 2; h.api.setHeaderDetector(() => wait.promise);
  const initial = h.api.inspectFile(f.state); h.api.closeFile(f.state.id); wait.resolve(header); await initial;
  assert.equal(f.state.header, null); assert.equal(f.reads.length, 0); assert.equal(f.state.rows.length, 0); assertDisabled(h, true);
});

function loadedValues(h, values, name = 'sort.arrow') {
  const f = h.fixture(name);
  f.state.rows = values.map((value, i) => ({ recordNumber: i + 1, value: { value } }));
  f.state.pageResult = { page: 1, pageSize: 1, generation: f.state.readGeneration };
  h.api.renderData(f.state);
  return f;
}
function tableHeaders(h) { return h.get('#dataTableWrap').children[0].children[0].children[0].children; }
function headerButton(h, index = 1) { return tableHeaders(h)[index].children[0]; }
function tableOrder(h) { return h.get('#dataTableWrap').children[0].children[1].children.map(row => Number(row.children[0].textContent)); }
function csvOrder(h, fs) { return h.api.buildCurrentCsv(fs).split('\r\n').slice(1).map(line => Number(line.split(',')[0])); }
function longBytes(last, length = 120) { const bytes = new Uint8Array(length); bytes[length - 1] = last; return bytes; }

for (const [label, wrap] of [
  ['binary', bytes => bytes],
  ['nested struct', bytes => ({ payload: bytes })],
  ['nested list/map', bytes => [{ payload: new Map([['bytes', bytes], ['large', 9007199254740993n]]) }]]
]) {
  for (const dir of [1, -1]) test(`${label} sorting uses complete values past compact preview limits (${dir})`, () => {
    const h = harness(), f = loadedValues(h, [wrap(longBytes(2)), wrap(longBytes(1)), wrap(longBytes(2)), null]);
    assert.equal(h.api.cellText(f.state.rows[0].value.value), h.api.cellText(f.state.rows[1].value.value));
    const source = f.state.rows.slice();
    f.state.sort = { field: f.state.fields[0], dir }; h.api.renderData(f.state);
    const expected = dir === 1 ? [2, 1, 3, 4] : [1, 3, 2, 4];
    assert.deepEqual(tableOrder(h), expected);
    assert.deepEqual(csvOrder(h, f.state), expected);
    h.click('#recordModeButton');
    assert.deepEqual(h.get('#recordList').children.map(card => Number(card.children[0].children[0].textContent.match(/\d+$/)[0])), expected);
    assert.deepEqual(f.state.rows, source, 'sorting never mutates the loaded source order');
    assert.equal(f.reads.length, 0, 'sorting never reads another batch');
  });
}
test('sorting prepares each complete comparison key once per sort', () => {
  const h = harness(); let serializations = 0, accesses = 0;
  const f = loadedValues(h, []);
  f.state.rows = Array.from({ length: 100 }, (_, i) => ({ recordNumber: i + 1, value: { get value() { accesses++; return { toJSON() { serializations++; return { payload: longBytes((i * 37) % 100) }; } }; } } }));
  f.state.sort = { field: f.state.fields[0], dir: 1 };
  const sorted = h.api.sortedRows(f.state);
  assert.equal(serializations, 100, 'serialization is outside the comparison callback');
  assert.equal(accesses, 100, 'each row field is read once');
  assert.equal(sorted[0].recordNumber, 1);
  assert.equal(f.reads.length, 0);
});
test('primitive sorting keeps numeric precision, null-last, stable ties, and source rows', () => {
  const h = harness();
  for (const [values, asc, desc] of [
    [[9007199254740993n, 9007199254740991, 9007199254740992n, null, undefined, 9007199254740993n], [2, 3, 1, 6, 4, 5], [1, 6, 3, 2, 4, 5]],
    [[10, -2, 0, 1.5, null], [2, 3, 4, 1, 5], [1, 4, 3, 2, 5]],
    [['b', 'a', 'b', null], [2, 1, 3, 4], [1, 3, 2, 4]],
    [[true, false, false, null], [2, 3, 1, 4], [1, 2, 3, 4]],
    [[new Date('2026-02-01Z'), new Date('2026-01-01Z'), null], [2, 1, 3], [1, 2, 3]]
  ]) {
    const f = loadedValues(h, values), original = f.state.rows.slice();
    for (const [dir, expected] of [[1, asc], [-1, desc]]) {
      f.state.sort = { field: f.state.fields[0], dir };
      assert.deepEqual(Array.from(h.api.sortedRows(f.state), row => row.recordNumber), expected);
      assert.deepEqual(f.state.rows, original);
    }
  }
});
test('native sortable headers expose direction, cycle three states, and restore keyboard focus', () => {
  const h = harness(), f = loadedValues(h, [2, 1, 2, null]);
  const header = tableHeaders(h)[1], button = headerButton(h);
  assert.equal(button?.tag, 'button'); assert.equal(button.type, 'button');
  assert.equal(header.attributes.scope, 'col');
  assert.equal(button.textContent, 'value');
  assert.match(button.attributes['aria-label'], /value.*ascending/i);
  assert.equal(button.listeners.keydown, undefined, 'native Enter/Space activation needs no duplicate handler');
  button.focus(); button.listeners.click();
  assert.deepEqual(tableOrder(h), [2, 1, 3, 4]); assert.equal(tableHeaders(h)[1].attributes['aria-sort'], 'ascending');
  assert.equal(h.get('#sortSummary').textContent, 'Current page: value · ascending');
  assert.equal(h.get('#clearSortButton').disabled, false);
  assert.equal(h.document.activeElement, headerButton(h));
  headerButton(h).listeners.click();
  assert.deepEqual(tableOrder(h), [1, 3, 2, 4]); assert.equal(tableHeaders(h)[1].attributes['aria-sort'], 'descending');
  assert.match(headerButton(h).attributes['aria-label'], /clear.*value/i);
  headerButton(h).listeners.click();
  assert.deepEqual(tableOrder(h), [1, 2, 3, 4]); assert.equal(f.state.sort, null);
  assert.equal(tableHeaders(h)[1].attributes['aria-sort'], undefined);
  assert.equal(h.get('#sortSummary').textContent, 'Current page: source order');
  assert.equal(h.get('#clearSortButton').disabled, true);
  assert.equal(f.reads.length, 0);
});
test('clear-sort remains available in Record view and with a hidden sorted field', () => {
  const h = harness(), f = loadedValues(h, [2, 1]);
  f.state.fields.push({ index: 1, name: 'label' });
  for (const row of f.state.rows) row.value.label = 'row ' + row.recordNumber;
  headerButton(h).listeners.click();
  h.click('#columnsButton');
  h.document.querySelectorAll('#columnsList input')[0].checked = false;
  h.get('#columnsList').listeners.change();
  h.click('#applyColumnsButton');
  assert.equal(tableHeaders(h).length, 2);
  assert.equal(headerButton(h).textContent, 'label');
  assert.equal(h.api.buildCurrentCsv(f.state), '__record,label\r\n2,row 2\r\n1,row 1');
  assert.equal(h.get('#sortSummary').textContent, 'Current page: value · ascending (hidden column)');
  assert.equal(h.get('#clearSortButton').disabled, false);
  h.click('#recordModeButton');
  assert.equal(h.get('#clearSortButton').disabled, false);
  assert.deepEqual(csvOrder(h, f.state), [2, 1]);
  h.click('#clearSortButton');
  assert.equal(f.state.sort, null); assert.deepEqual(csvOrder(h, f.state), [1, 2]);
  assert.equal(h.get('#sortSummary').textContent, 'Current page: source order');
  assert.equal(f.reads.length, 0);
});
test('column selection needs at least one field and Show all restores Done', async () => {
  const h = harness(), f = loadedValues(h, [7]);
  h.click('#columnsButton');
  const input = h.document.querySelectorAll('#columnsList input')[0];
  input.checked = false;
  h.get('#columnsList').listeners.change();
  assert.equal(h.get('#applyColumnsButton').disabled, true);
  assert.equal(h.get('#columnError').hidden, false);
  h.click('#applyColumnsButton'); // A direct callback must also reject the empty selection.
  assert.equal(h.get('#columnsDialog').open, true);
  assert.equal(f.state.hiddenFields.size, 0);
  h.click('#showAllColumnsButton');
  assert.equal(input.checked, true);
  assert.equal(h.get('#applyColumnsButton').disabled, false);
  assert.equal(h.get('#columnError').hidden, true);
  h.click('#applyColumnsButton');
  assert.equal(h.get('#columnsDialog').open, false);
  assertDisabled(h, false);
  await h.click('#copyCsvButton');
  assert.equal(h.writes.at(-1), '__record,value\r\n1,7');
});
test('no visible data fields means no number-only table, CSV or success notice', async () => {
  const h = harness(), f = loadedValues(h, [2, 1]);
  f.state.hiddenFields.add(0);
  h.api.renderData(f.state);
  assert.equal(h.get('#dataTableWrap').children[0].textContent, 'No columns to display.');
  assert.equal(h.api.buildCurrentCsv(f.state), '');
  assertDisabled(h, true);
  await noExports(h);
  f.state.fields = [];
  f.state.hiddenFields.clear();
  h.api.renderData(f.state);
  assert.equal(h.get('#columnsButton').disabled, true);
  h.click('#recordModeButton');
  assertDisabled(h, true);
  await noExports(h);
  assert.equal(h.get('#appToastMessage').textContent, '');
});
test('sort controls and next-action labels update between English and Japanese without changing sort', () => {
  const h = harness(), f = loadedValues(h, [2, 1]); headerButton(h).listeners.click();
  h.click('#languageButton');
  assert.equal(h.get('#sortSummary').textContent, '現在ページ: value · 昇順');
  assert.equal(h.get('#clearSortButton').textContent, '並べ替えを解除');
  assert.match(headerButton(h).attributes['aria-label'], /value.*降順/);
  assert.deepEqual(tableOrder(h), [2, 1]);
  f.state.hiddenFields.add(0); h.api.renderData(f.state);
  assert.match(h.get('#sortSummary').textContent, /非表示の列/);
  h.click('#clearSortButton'); assert.equal(h.get('#sortSummary').textContent, '現在ページ: 元の順序');
  h.click('#languageButton'); assert.equal(h.get('#clearSortButton').textContent, 'Clear sort');
  assert.equal(f.reads.length, 0);
});
test('sort status is per file and stale header callbacks cannot mutate another active tab', () => {
  const h = harness(), a = loadedValues(h, [2, 1], 'a.arrow');
  const oldButton = headerButton(h); oldButton.listeners.click();
  const b = loadedValues(h, [4, 3], 'b.arrow');
  assert.equal(h.get('#sortSummary').textContent, 'Current page: source order');
  oldButton.listeners.click(); assert.equal(a.state.sort.dir, 1); assert.equal(b.state.sort, null);
  h.api.activateFile(a.state.id); assert.equal(h.get('#sortSummary').textContent, 'Current page: value · ascending');
  h.api.closeFile(a.state.id); oldButton.listeners.click();
  assert.equal(h.get('#sortSummary').textContent, 'Current page: source order');
  h.api.closeFile(b.state.id); assert.equal(h.get('#clearSortButton').disabled, true);
  h.click('#clearSortButton'); assert.equal(h.api.state.files.length, 0);
});
test('sort controls are safe while loading or failed and page navigation still clears sort', async () => {
  const h = harness(), f = h.fixture(); await complete(await h.start(f, 1), 101);
  headerButton(h).listeners.click(); const old = headerButton(h);
  const next = h.click('#nextButton'); await tick();
  assert.equal(f.state.sort, null); assert.equal(h.get('#clearSortButton').disabled, true);
  old.listeners.click(); assert.equal(f.state.sort, null);
  f.reads.at(-1).reject(new Error('failed next page')); await next;
  assert.equal(h.get('#clearSortButton').disabled, true); old.listeners.click(); assert.equal(f.state.sort, null);
  await complete(await h.start(f, 2), 202); headerButton(h).listeners.click();
  h.click('#clearSortButton'); assert.equal(f.state.sort, null); assert.equal(f.state.page, 2);
  assert.equal(f.state.rows[0].recordNumber, 2);
});
test('sort toolbar exists outside either view and has a polite summary with a native clear button', () => {
  assert.match(html, /id="sortSummary"[^>]*role="status"[^>]*aria-live="polite"/);
  assert.match(html, /<button[^>]*id="clearSortButton"[^>]*type="button"[^>]*disabled/);
  assert.ok(html.indexOf('id="sortSummary"') < html.indexOf('id="dataTableWrap"'));
});

test('sort labels keep special column names as literal text in both languages', () => {
  const h = harness(), f = loadedValues(h, [2, 1]);
  const name = "<img onerror=alert(1)> {direction} {hidden} 日本語 $& $` $\'";
  f.state.fields[0].name = name;
  for (const row of f.state.rows) row.value[name] = row.value.value;
  h.api.renderData(f.state); headerButton(h).listeners.click();
  assert.equal(headerButton(h).textContent, name);
  assert.equal(headerButton(h).attributes['aria-label'], `Sort ${name} descending`);
  assert.equal(h.get('#sortSummary').textContent, `Current page: ${name} · ascending`);
  h.click('#languageButton');
  assert.equal(h.get('#sortSummary').textContent, `現在ページ: ${name} · 昇順`);
});
test('retained header from an earlier successful page cannot sort its replacement page', async () => {
  const h = harness(), f = h.fixture(); await complete(await h.start(f, 1), 101);
  const oldButton = headerButton(h);
  await complete(await h.start(f, 2), 202);
  oldButton.listeners.click(); assert.equal(f.state.sort, null);
  assert.equal(h.get('#sortSummary').textContent, 'Current page: source order');
  assert.equal(f.state.page, 2); assert.equal(f.state.rows[0].recordNumber, 2);
});
test('sort change to another column starts ascending and does not mutate page readiness or output names', () => {
  const h = harness(), f = loadedValues(h, [2, 1]);
  f.state.fields.push({ index: 1, name: 'second' });
  f.state.rows[0].value.second = 3; f.state.rows[1].value.second = 4;
  const page = f.state.pageResult; f.state.outputFilename = 'edited-export'; h.api.renderData(f.state);
  headerButton(h).listeners.click(); headerButton(h).listeners.click();
  headerButton(h, 2).listeners.click();
  assert.equal(f.state.sort.field.name, 'second'); assert.equal(f.state.sort.dir, 1);
  assert.equal(tableHeaders(h)[1].attributes['aria-sort'], undefined);
  assert.equal(tableHeaders(h)[2].attributes['aria-sort'], 'ascending');
  assert.equal(f.state.pageResult, page); assert.equal(f.state.outputFilename, 'edited-export');
  assert.deepEqual(tableOrder(h), [1, 2]);
});
test('empty success and unloaded/error states keep sort controls neutral and disabled', async () => {
  const h = harness(); assert.equal(h.get('#clearSortButton').disabled, true);
  assert.equal(h.get('#sortSummary').textContent, 'Current page: not loaded');
  const empty = h.fixture('empty.arrow', []); await h.api.readPage(empty.state);
  assert.equal(h.get('#clearSortButton').disabled, true);
  assert.equal(h.get('#sortSummary').textContent, 'Current page: source order');
  h.click('#recordModeButton'); h.click('#clearSortButton'); assert.equal(empty.state.sort, null);
  const unloaded = h.mount(h.api.buildFileState({ name: 'unloaded.arrow' }));
  assert.equal(h.get('#clearSortButton').disabled, true);
  assert.equal(h.get('#sortSummary').textContent, 'Current page: not loaded');
  unloaded.error = 'bad header'; unloaded.inspection = 'error'; h.api.renderActive();
  h.click('#clearSortButton'); assert.equal(unloaded.sort, null);
});
test('page-size callback clears sorting and keeps retained headers inert through the replacement read', async () => {
  const h = harness(), f = h.fixture(); await complete(await h.start(f, 1), 101);
  headerButton(h).listeners.click(); const old = headerButton(h);
  const resized = h.get('#pageSizeSelect').listeners.change({ target: { value: '2' } }); await tick();
  assert.equal(f.state.sort, null); assert.equal(f.state.page, 1); assert.equal(f.state.pageSize, 2);
  old.listeners.click(); assert.equal(f.state.sort, null); assert.equal(h.get('#clearSortButton').disabled, true);
  // The first batch is cached; only the second body needs a new read.
  f.reads.at(-1).resolve(intBody(202)); await resized;
  old.listeners.click(); assert.equal(f.state.sort, null);
  assert.equal(h.get('#sortSummary').textContent, 'Current page: source order');
  assert.deepEqual(tableOrder(h), [1, 2]); assert.equal(f.reads.length, 2);
});

function decimalColumn(api, coefficients, scale, bitWidth = 128) {
  const width = bitWidth / 8, validityLength = Math.ceil(coefficients.length / 8);
  const bytes = new Uint8Array(validityLength + coefficients.length * width);
  coefficients.forEach((coefficient, index) => {
    if (coefficient === null) return;
    bytes[index >> 3] |= 1 << (index & 7);
    let value = BigInt.asUintN(bitWidth, coefficient);
    for (let offset = 0; offset < width; offset++) { bytes[validityLength + index * width + offset] = Number(value & 255n); value >>= 8n; }
  });
  const type = { id: 7, name: 'decimal', precision: bitWidth === 128 ? 38 : 76, scale, bitWidth };
  const field = { name: 'value', type, children: [] };
  const batch = { length: coefficients.length, nodes: [{ length: coefficients.length, nullCount: coefficients.filter(value => value === null).length }], buffers: [{ offset: 0, length: validityLength }, { offset: validityLength, length: coefficients.length * width }], compression: null };
  return { type, values: api.decodeBatchColumns([field], batch, bytes, new Map()).get('value') };
}
for (const [scale, bitWidth] of [[2, 128], [2, 256], [0, 128], [-2, 128]]) {
  test(`typed decimal${bitWidth} scale ${scale} sorting retains exact coefficients, null-last and stable ties`, () => {
    const h = harness(), magnitude = 10n ** BigInt(bitWidth === 128 ? 35 : 73);
    const coefficients = [magnitude + 2n, magnitude + 1n, -magnitude - 1n, -magnitude - 2n, null, magnitude + 1n];
    const decoded = decimalColumn(h.api, coefficients, scale, bitWidth), f = loadedValues(h, decoded.values);
    f.state.fields[0].type = decoded.type;
    const original = f.state.rows.slice(), displayed = f.state.rows.map(row => row.value.value);
    for (const [dir, expected] of [[1, [4, 3, 2, 6, 1, 5]], [-1, [1, 2, 6, 3, 4, 5]]]) {
      f.state.sort = { field: f.state.fields[0], dir }; h.api.renderData(f.state);
      assert.deepEqual(tableOrder(h), expected); assert.deepEqual(csvOrder(h, f.state), expected);
      assert.deepEqual(f.state.rows, original); assert.deepEqual(f.state.rows.map(row => row.value.value), displayed);
      assert.equal(f.reads.length, 0);
    }
  });
}
test('decimal ordering handles negative fractions, zero and positive values without changing exported spelling', () => {
  const h = harness(), decoded = decimalColumn(h.api, [1000n, -200n, -1820n, -2098n, 0n, null, -2098n], 2);
  const f = loadedValues(h, decoded.values); f.state.fields[0].type = decoded.type; f.state.sort = { field: f.state.fields[0], dir: 1 };
  assert.equal(h.api.buildCurrentCsv(f.state), '__record,value\r\n4,-20.98\r\n7,-20.98\r\n3,-18.20\r\n2,-2.00\r\n5,0.00\r\n1,10.00\r\n6,null');
});
test('dictionary-decoded decimals use their logical value type while ordinary text keeps lexical order', () => {
  const h = harness(), type = { id: 7, name: 'decimal', precision: 10, scale: 2, bitWidth: 128 };
  const field = { name: 'value', type, children: [], dictionary: { id: 1n, indexType: { id: 2, name: 'int', bitWidth: 8, signed: true } } };
  const values = h.api.decodeBatchColumns([field], { length: 4, nodes: [{ length: 4, nullCount: 1 }], buffers: [{ offset: 0, length: 1 }, { offset: 1, length: 4 }], compression: null }, Uint8Array.from([7, 0, 1, 2, 0]), new Map([['1', ['10.00', '-2.00', '2.00']]])).get('value');
  const f = loadedValues(h, values); f.state.fields[0] = { ...field, index: 0 }; f.state.sort = { field: f.state.fields[0], dir: 1 };
  assert.deepEqual(Array.from(h.api.sortedRows(f.state), row => row.recordNumber), [2, 3, 1, 4]);
  f.state.fields[0].type = { id: 5, name: 'utf8' };
  assert.deepEqual(Array.from(h.api.sortedRows(f.state), row => row.recordNumber), [2, 1, 3, 4]);
});
test('Apache decimal IPC fixture page 7 sorts numerically in Table, Record, Copy and Save with exact values', async () => {
  const h = harness(), file = new File([fs.readFileSync(path.join(__dirname, 'fixtures/generated_decimal.arrow'))], 'generated_decimal.arrow');
  const state = h.mount(h.api.buildFileState(file)); await h.api.inspectFile(state);
  assert.equal(state.error, ''); assert.equal(state.totalRows, 306); assert.equal(state.header.batches.length, 36); assert.equal(state.fields[0].type.id, 7);
  await h.get('#pageSizeSelect').listeners.change({ target: { value: '50' } });
  await h.get('#pageJump').listeners.change({ target: { value: '7' } });
  const original = state.rows.slice(); assert.deepEqual(Array.from(original, row => row.recordNumber), [301, 302, 303, 304, 305, 306]);
  assert.deepEqual(Array.from(original, row => row.value.f0), ['229.67', '-20.98', '-18.20', '252.01', null, null]);
  for (const field of state.fields.slice(1)) state.hiddenFields.add(field.index);
  h.api.renderData(state); headerButton(h).listeners.click();
  const ascending = [302, 303, 301, 304, 305, 306];
  assert.deepEqual(tableOrder(h), ascending); assert.deepEqual(csvOrder(h, state), ascending);
  const csv = '__record,f0\r\n302,-20.98\r\n303,-18.20\r\n301,229.67\r\n304,252.01\r\n305,null\r\n306,null';
  assert.equal(h.api.buildCurrentCsv(state), csv); await h.click('#copyCsvButton'); assert.equal(h.writes.at(-1), csv);
  h.click('#downloadCsvButton'); assert.equal(await h.downloads.find(entry => entry.blob).blob.text(), csv);
  h.click('#recordModeButton'); assert.deepEqual(h.get('#recordList').children.map(card => Number(card.children[0].children[0].textContent.match(/\d+$/)[0])), ascending);
  h.click('#tableModeButton'); headerButton(h).listeners.click(); assert.deepEqual(tableOrder(h), [304, 301, 303, 302, 305, 306]);
  h.click('#clearSortButton'); assert.deepEqual(tableOrder(h), [301, 302, 303, 304, 305, 306]); assert.deepEqual(state.rows, original);
});
test('Apache decimal IPC pages match independent gold coefficients in both sort directions', async () => {
  const h = harness(), state = h.mount(h.api.buildFileState(new File([fs.readFileSync(path.join(__dirname, 'fixtures/generated_decimal.arrow'))], 'gold.arrow')));
  const gold = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/generated_decimal.expected.json'), 'utf8'));
  await h.api.inspectFile(state); assert.equal(state.error, '');
  for (const [pageSize, page] of [[100, 1], [100, 2], [100, 4], [50, 7]]) {
    state.pageSize = pageSize; state.page = page; await h.api.readPage(state);
    const expectedRows = gold.records.slice((page - 1) * pageSize, page * pageSize), original = state.rows.slice();
    assert.deepEqual(Array.from(original, row => row.recordNumber), expectedRows.map(row => row.recordNumber));
    for (const direction of [1, -1]) {
      state.sort = { field: state.fields[0], dir: direction };
      const expected = expectedRows.slice().sort((a, b) => {
        if (a.coefficient === null && b.coefficient === null) return a.recordNumber - b.recordNumber;
        if (a.coefficient === null) return 1; if (b.coefficient === null) return -1;
        const x = BigInt(a.coefficient), y = BigInt(b.coefficient);
        return (x < y ? -1 : x > y ? 1 : 0) * direction || a.recordNumber - b.recordNumber;
      }).map(row => row.recordNumber);
      assert.deepEqual(Array.from(h.api.sortedRows(state), row => row.recordNumber), expected);
      assert.deepEqual(csvOrder(h, state), expected); assert.deepEqual(state.rows, original);
    }
  }
});


// Data correctness regressions: valid Arrow schemas can repeat field names,
// replace stream dictionaries, and use arbitrary Map entry names.
test('same-name columns and nested Struct children retain independent values in table and CSV', async () => {
  const h = harness(), f = h.fixture('repeated.arrow', [0]);
  const field = () => ({ name: 'id', type: { id: 2, name: 'int', bitWidth: 32, signed: true }, children: [] });
  f.state.header.schema.fields = [field(), field()];
  f.state.fields = h.api.rootFields(f.state.header.schema);
  f.state.header.batches[0].batch = {
    length: 1, nodes: [{ length: 1 }, { length: 1 }],
    buffers: [{ offset: 0, length: 0 }, { offset: 0, length: 4 }, { offset: 4, length: 0 }, { offset: 4, length: 4 }], compression: null
  };
  f.state.header.batches[0].bodyLength = 8;
  const bytes = new Uint8Array(8), view = new DataView(bytes.buffer);
  view.setInt32(0, 111, true); view.setInt32(4, 222, true);
  const request = await h.start(f, 1); request.read.resolve(bytes.buffer); await request.promise;
  assert.equal(f.state.error, '');
  assert.equal(f.state.rows[0].value['id [1]'], 111);
  assert.equal(f.state.rows[0].value['id [2]'], 222);
  assert.equal(h.api.buildCurrentCsv(f.state), '__record,id [1],id [2]\r\n1,111,222');
  assert.equal(headerButton(h).textContent, 'id [1]');
  assert.equal(headerButton(h, 2).textContent, 'id [2]');
  headerButton(h, 2).listeners.click();
  assert.equal(h.get('#sortSummary').textContent, 'Current page: id [2] · ascending');
  assert.equal(h.api.buildCurrentCsv(f.state), '__record,id [1],id [2]\r\n1,111,222');
  const struct = { name: 'nested', type: { id: 13, name: 'struct' }, children: [field(), field()] };
  const nestedBatch = { length: 1, nodes: [{ length: 1 }, { length: 1 }, { length: 1 }],
    buffers: [{ offset: 0, length: 0 }, { offset: 0, length: 0 }, { offset: 0, length: 4 }, { offset: 4, length: 0 }, { offset: 4, length: 4 }], compression: null };
  const nested = h.api.decodeBatchColumns([struct], nestedBatch, bytes, new Map()).get('nested')[0];
  assert.equal(nested['id [1]'], 111); assert.equal(nested['id [2]'], 222);
});

test('stream dictionary replacement applies to subsequent record batches, not earlier rows', async () => {
  const h = harness(), f = h.fixture('replacements.arrows', [0, 0]);
  const field = { name: 'value', type: { id: 5, name: 'utf8' }, children: [],
    dictionary: { id: 1, indexType: { id: 2, name: 'int', bitWidth: 8, signed: false } } };
  const dictBatch = { length: 1, nodes: [{ length: 1 }],
    buffers: [{ offset: 0, length: 0 }, { offset: 0, length: 8 }, { offset: 8, length: 1 }], compression: null };
  const rowBatch = { length: 1, nodes: [{ length: 1 }],
    buffers: [{ offset: 0, length: 0 }, { offset: 0, length: 1 }], compression: null };
  function dictBody(value) {
    const b = new Uint8Array(9), dv = new DataView(b.buffer);
    dv.setInt32(0, 0, true); dv.setInt32(4, 1, true); b[8] = value.charCodeAt(0);
    return b;
  }
  const chunks = new Map([[8, dictBody('A')], [32, dictBody('B')], [100, Uint8Array.of(0)], [200, Uint8Array.of(0)]]);
  f.state.file = { name: 'replacements.arrows', size: 300, lastModified: 0, slice(start) {
    const bytes = chunks.get(start);
    assert.ok(bytes, 'unexpected file read at ' + start);
    return { arrayBuffer: async () => bytes.buffer };
  } };
  f.state.header.schema.fields = [field]; f.state.fields = h.api.rootFields(f.state.header.schema);
  f.state.header.dictionaries = [
    { id: 1, offset: 0, bodyStart: 8, bodyLength: 9, isDelta: false, batch: dictBatch },
    { id: 1, offset: 24, bodyStart: 32, bodyLength: 9, isDelta: false, batch: dictBatch }
  ];
  f.state.header.batches = [
    { index: 0, offset: 20, bodyStart: 100, bodyLength: 1, rowStart: 0, rowEnd: 1, batch: rowBatch },
    { index: 1, offset: 44, bodyStart: 200, bodyLength: 1, rowStart: 1, rowEnd: 2, batch: rowBatch }
  ];
  f.state.totalRows = 2;
  await h.api.readPage(f.state);
  assert.equal(f.state.error, '');
  assert.equal(f.state.rows[0].value.value, 'A');
  assert.equal(h.api.buildCurrentCsv(f.state), '__record,value\r\n1,A');
  f.state.page = 2; await h.api.readPage(f.state);
  assert.equal(f.state.error, '');
  assert.equal(f.state.rows[0].value.value, 'B');
  assert.equal(h.api.buildCurrentCsv(f.state), '__record,value\r\n2,B');
  f.state.page = 1; await h.api.readPage(f.state);
  assert.equal(f.state.rows[0].value.value, 'A', 'backward navigation must restore prior dictionary meaning');
});

test('Map entries use child positions rather than assuming key/value child names', () => {
  const h = harness();
  const map = { name: 'attributes', type: { id: 17, name: 'map' }, children: [
    { name: 'entries', type: { id: 13, name: 'struct' }, children: [
      { name: 'k', type: { id: 5, name: 'utf8' }, children: [] },
      { name: 'v', type: { id: 2, name: 'int', bitWidth: 32, signed: true }, children: [] }
    ] }
  ] };
  const data = new Uint8Array(21), dv = new DataView(data.buffer);
  dv.setInt32(0, 0, true); dv.setInt32(4, 1, true);
  dv.setInt32(8, 0, true); dv.setInt32(12, 1, true);
  data[16] = 88; dv.setInt32(17, 7, true);
  const batch = { length: 1, nodes: [{ length: 1 }, { length: 1 }, { length: 1 }, { length: 1 }],
    buffers: [
      { offset: 0, length: 0 }, { offset: 0, length: 8 }, { offset: 8, length: 0 },
      { offset: 8, length: 0 }, { offset: 8, length: 8 }, { offset: 16, length: 1 },
      { offset: 17, length: 0 }, { offset: 17, length: 4 }
    ], compression: null };
  const value = h.api.decodeBatchColumns([map], batch, data, new Map()).get('attributes')[0];
  assert.equal(value.X, 7);
});

test('negative decimal scales multiply coefficients without altering exact CSV values', () => {
  const h = harness(), field = { name: 'amount', type: { id: 7, name: 'decimal', bitWidth: 128, precision: 10, scale: -2 }, children: [] };
  const body = new Uint8Array(48);
  for (const [i, coefficient] of [123n, -123n, 0n].entries()) {
    let value = BigInt.asUintN(128, coefficient);
    for (let j = 0; j < 16; j++) { body[i * 16 + j] = Number(value & 255n); value >>= 8n; }
  }
  const batch = { length: 3, nodes: [{ length: 3, nullCount: 0 }],
    buffers: [{ offset: 0, length: 0 }, { offset: 0, length: 48 }], compression: null };
  const decoded = Array.from(h.api.decodeBatchColumns([field], batch, body, new Map()).get('amount'));
  assert.deepEqual(decoded, ['12300', '-12300', '0']);
  const f = loadedValues(h, decoded); f.state.fields[0].type = field.type;
  f.state.sort = { field: f.state.fields[0], dir: 1 };
  assert.deepEqual(Array.from(h.api.sortedRows(f.state), x => x.recordNumber), [2, 3, 1]);
});

test('microsecond and nanosecond timestamps retain fractions including negative epochs in CSV', () => {
  const h = harness();
  for (const [unit, raw, timezone, expected] of [
    [2, 1234567n, 'UTC', '1970-01-01T00:00:01.234567Z'],
    [3, 1234567890n, 'UTC', '1970-01-01T00:00:01.234567890Z'],
    [3, -1n, 'UTC', '1969-12-31T23:59:59.999999999Z'],
    [2, -1n, '', '1969-12-31T23:59:59.999999']
  ]) {
    const field = { name: 'value', type: { id: 10, name: 'timestamp', unit, timezone }, children: [] };
    const body = new Uint8Array(8); new DataView(body.buffer).setBigInt64(0, raw, true);
    const batch = { length: 1, nodes: [{ length: 1 }],
      buffers: [{ offset: 0, length: 0 }, { offset: 0, length: 8 }], compression: null };
    const actual = h.api.decodeBatchColumns([field], batch, body, new Map()).get('value')[0];
    assert.equal(actual, expected);
    const f = loadedValues(h, [actual]); assert.equal(h.api.buildCurrentCsv(f.state), '__record,value\r\n1,' + expected);
  }
});


test('schema field named __proto__ survives row mapping, CSV, and nested Struct decoding', async () => {
  const h = harness(), f = h.fixture('special-names.arrow', [73]);
  const field = { name: '__proto__', type: { id: 2, name: 'int', bitWidth: 32, signed: true }, children: [] };
  f.state.header.schema.fields = [field];
  f.state.fields = h.api.rootFields(f.state.header.schema);
  const page = await h.start(f, 1);
  page.read.resolve(intBody(73));
  await page.promise;
  const row = f.state.rows[0].value;
  assert.equal(Object.hasOwn(row, '__proto__'), true, 'reserved property name must be an own field');
  assert.equal(row.__proto__, 73);
  assert.equal(h.api.buildCurrentCsv(f.state), '__record,__proto__\r\n1,73');

  const struct = { name: 'outer', type: { id: 13, name: 'struct' }, children: [field] };
  const batch = { length: 1, nodes: [{ length: 1 }, { length: 1 }],
    buffers: [{ offset: 0, length: 0 }, { offset: 0, length: 0 }, { offset: 0, length: 4 }], compression: null };
  const nested = h.api.decodeBatchColumns([struct], batch, new Uint8Array(intBody(73)), new Map()).get('outer')[0];
  assert.equal(Object.hasOwn(nested, '__proto__'), true);
  assert.equal(nested.__proto__, 73);
  assert.deepEqual(JSON.parse(h.api.prettyValue(nested)), JSON.parse('{"__proto__":73}'));
});

test('invalid string and list offsets fail instead of displaying another byte slice', () => {
  const h = harness();
  const textField = { name: 'text', type: { id: 5, name: 'utf8' }, children: [] };
  const textBatch = { length: 1, nodes: [{ length: 1 }], compression: null,
    buffers: [{ offset: 0, length: 0 }, { offset: 0, length: 8 }, { offset: 8, length: 5 }] };
  const badText = new Uint8Array(13), dv = new DataView(badText.buffer);
  dv.setInt32(0, -5, true); dv.setInt32(4, 10, true);
  badText.set([65, 66, 67, 68, 69], 8);
  assert.throws(() => h.api.decodeBatchColumns([textField], textBatch, badText, new Map()), /Arrow string\/binary offsets are invalid/);

  const listField = { name: 'list', type: { id: 12, name: 'list' }, children: [
    { name: 'item', type: { id: 2, name: 'int', signed: true, bitWidth: 32 }, children: [] }
  ] };
  const listBatch = { length: 1, nodes: [{ length: 1 }, { length: 1 }], compression: null,
    buffers: [{ offset: 0, length: 0 }, { offset: 0, length: 8 }, { offset: 8, length: 0 }, { offset: 8, length: 4 }] };
  const badList = new Uint8Array(12), lv = new DataView(badList.buffer);
  lv.setInt32(0, 0, true); lv.setInt32(4, 4, true); lv.setInt32(8, 1, true);
  assert.throws(() => h.api.decodeBatchColumns([listField], listBatch, badList, new Map()), /Arrow list\/map offsets are invalid/);
});


test('IPC framing rejects truncated body even if missing bytes fit inside alignment padding', async () => {
  const h = harness();
  // Four metadata bytes + an 8-byte declared body, but only 5 body bytes exist.
  const fileBytes = Uint8Array.from([4, 0, 0, 0, 1, 2, 3, 4, 100, 101, 102, 103, 104]);
  const file = { size: fileBytes.length, slice(start, end) {
    return { arrayBuffer: async () => fileBytes.slice(start, end).buffer };
  } };
  h.api.setMessageParser(() => ({ bodyLength: 8 }));
  await assert.rejects(h.api.readFrame(file, 0), /Truncated Arrow IPC message body/);
});

test('the phone close action targets the selected file and returns focus to a visible control', () => {
  const h = harness(), first = loadedValues(h, [7], 'first.arrow'), second = loadedValues(h, [8], 'second.arrow');
  h.get('#fileSelect').listeners.change({ target: { value: first.state.id } });
  assert.equal(h.get('#closeFileButton').attributes['aria-label'], 'Close first.arrow');
  h.click('#languageButton');
  assert.equal(h.get('#closeFileButton').attributes['aria-label'], '閉じる first.arrow');
  h.click('#closeFileButton');
  assert.equal(h.api.state.activeId, second.state.id);
  assert.equal(h.document.activeElement, h.get('#fileSelect'));
  assert.equal(h.get('#closeFileButton').attributes['aria-label'], '閉じる second.arrow');
  assert.equal(h.api.buildCurrentCsv(second.state), '__record,value\r\n1,8');
  h.click('#closeFileButton');
  assert.equal(h.document.activeElement, h.get('#chooseButton'));
  assert.equal(h.api.state.files.length, 0);
  assertDisabled(h, true);
});

test('a bad IPC file and a loaded neighbor keep independent, translatable status', async () => {
  const h = harness();
  const valid = new File([fs.readFileSync(path.join(__dirname, 'fixtures/generated_decimal.arrow'))], 'ok.arrow');
  await h.get('#fileInput').listeners.change({ target: { files: [new File(['not arrow'], 'bad.arrow'), valid] } });
  const [bad, good] = h.api.state.files;
  const status = h.get('#statusBanner');
  assert.match(status.textContent, /metadata length/);
  h.click('#languageButton');
  assert.match(status.textContent, /メタデータの長さ/);
  assert.doesNotMatch(status.textContent, /metadata|unexpectedly/);
  h.api.activateFile(good.id);
  assert.equal(status.textContent, '読み込みが完了しました。');
  assertDisabled(h, false);
  h.api.activateFile(bad.id);
  assertDisabled(h, true);
  h.click('#languageButton');
  assert.match(status.textContent, /metadata length/);
  const empty = h.mount(h.api.buildFileState(new File([], 'empty.ipc')));
  await h.api.inspectFile(empty);
  assert.match(status.textContent, /file is empty/);
  h.click('#languageButton');
  assert.match(status.textContent, /ファイルが空/);
});

test('localized read failures retain codec details and keep unknown diagnostics out of Japanese', async () => {
  const h = harness(), f = h.fixture();
  const batch = f.state.header.batches[0];
  batch.batch.compression = { codec: 1 };
  batch.batch.buffers[1].length = 8;
  const read = await h.start(f, 1);
  read.read.resolve(new ArrayBuffer(8));
  await read.promise;
  const status = h.get('#statusBanner');
  assert.match(status.textContent, /compressed with ZSTD/);
  h.click('#languageButton');
  assert.match(status.textContent, /ZSTDで圧縮/);
  assertDisabled(h, true);
  const retry = await h.start(f, 1);
  retry.read.reject(new Error('Unexpected browser error'));
  await retry.promise;
  assert.equal(status.textContent, 'データを読み込めませんでした。');
});

test('a visible CSV toast changes languages without repeating the export', async () => {
  const h = harness();
  loadedValues(h, [9]);
  h.click('#languageButton');
  h.click('#downloadCsvButton');
  const message = h.get('#appToastMessage');
  assert.equal(message.textContent, 'CSVを保存しました。');
  const downloads = h.downloads.length;
  h.click('#languageButton');
  assert.equal(h.get('#appToast').classList.contains('show'), true);
  assert.equal(message.textContent, 'CSV saved.');
  assert.equal(h.downloads.length, downloads);
  await h.click('#copyCsvButton');
  h.click('#languageButton');
  assert.equal(message.textContent, 'CSVをコピーしました。');
  assert.equal(h.writes.length, 1);
});

test('Table and Record distinguish null from quoted text without changing JSON or CSV', () => {
  const h = harness(), values = [null, 'null', { null: ['"null"', '<b>null</b>', '\\', null] }];
  const f = loadedValues(h, values);
  const csv = h.api.buildCurrentCsv(f.state);
  const rows = h.get('#dataTableWrap').children[0].children[1].children;
  assert.equal(rows[0].children[1].children[0].className, 'null-badge');
  assert.equal(rows[1].children[1].children.length, 0);
  h.click('#recordModeButton');
  for (const [i, card] of h.get('#recordList').children.entries()) {
    const [summary, pre] = card.children;
    for (const part of [summary.children[1], pre]) {
      assert.equal(part.children.filter(item => item.className === 'null-badge').length, i === 1 ? 0 : 1);
    }
    const text = pre.children.map(item => typeof item === 'string' ? item : item.textContent).join('');
    assert.equal(text, JSON.stringify({ value: values[i] }, null, 2));
    assert.equal(pre.tabIndex, 0);
    assert.equal(pre.attributes['aria-labelledby'], summary.children[0].id);
  }
  assert.equal(h.api.buildCurrentCsv(f.state), csv);
});
