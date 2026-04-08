const CONFIG = {
  GOOGLE_CLIENT_ID: '234412238648-urlqenjb0gjhcto01rr506tar75c7484.apps.googleusercontent.com',
  SPREADSHEET_ID: '1v5e7t8tTFhAFCsY-LN9DO7CS3YE90vWoSoCN4HOUM60',
  RECORD_SHEET: '記帳紀錄',
  FIELD_SHEET: '欄位表',
  SHEETS_SCOPE: 'https://www.googleapis.com/auth/spreadsheets',
};

const CATEGORY_TO_AMOUNT_KEY = {
  '收入': '收入',
  '必要支出': '必要支出',
  '想要支出': '想要支出',
  '投資': '投資',
  '儲蓄': '儲蓄',
};

const state = {
  tokenClient: null,
  accessToken: '',
  fields: [],
  fieldMap: {},
  paymentMethods: [],
  records: [],
  currentMonth: getMonthKey(new Date()),
};

const $ = (id) => document.getElementById(id);

const els = {
  authBadge: $('authBadge'),
  statusMsg: $('statusMsg'),
  clientIdText: $('clientIdText'),
  sheetIdText: $('sheetIdText'),
  btnAuth: $('btnAuth'),
  btnRefresh: $('btnRefresh'),
  btnSignOut: $('btnSignOut'),
  btnSave: $('btnSave'),
  entryForm: $('entryForm'),
  entryDate: $('entryDate'),
  mainCategory: $('mainCategory'),
  subCategory: $('subCategory'),
  paymentMethod: $('paymentMethod'),
  amount: $('amount'),
  note: $('note'),
  fieldTableBody: $('fieldTableBody'),
  monthFilter: $('monthFilter'),
  monthLabel: $('monthLabel'),
  summaryGrid: $('summaryGrid'),
  categoryBreakdown: $('categoryBreakdown'),
  recordsBody: $('recordsBody'),
};

const fallbackFields = [
  { main: '收入', subs: ['薪資', '獎金', '投資收入', '其他收入'], payment: '現金' },
  { main: '必要支出', subs: ['餐飲', '交通', '住房(水電/房租)', '通訊(手機/網路)', '保險醫療', '生活用品'], payment: '信用卡' },
  { main: '想要支出', subs: ['娛樂', '購物', '聚餐咖啡', '訂閱服務', '旅遊'], payment: '銀行轉帳' },
  { main: '投資', subs: ['股票', 'ETF', '基金', '其他投資'], payment: '電子支付' },
  { main: '儲蓄', subs: ['定存', '緊急預備金', '退休金', '目標存款'], payment: '自動扣款' },
];

document.addEventListener('DOMContentLoaded', () => {
  initUi();
  initGoogleIdentity();
  wireEvents();
});

function initUi() {
  const today = new Date();
  els.entryDate.value = toISODate(today);
  renderClientConfig();
  renderFieldTable(fallbackFields);
  populateCategorySelect(Object.keys(CATEGORY_TO_AMOUNT_KEY));
  els.monthFilter.value = getMonthKey(new Date());
  populatePaymentMethods(['現金', '信用卡', '銀行轉帳', '電子支付', '自動扣款']);
  updateFormHelpers();
  renderEmptyState();
}

function renderClientConfig() {
  els.clientIdText.textContent = isFilled(CONFIG.GOOGLE_CLIENT_ID) ? '已設定' : '尚未設定';
  els.sheetIdText.textContent = isFilled(CONFIG.SPREADSHEET_ID) ? '已設定' : '尚未設定';
}

function initGoogleIdentity() {
  const timer = setInterval(() => {
    if (!window.google?.accounts?.oauth2) return;
    clearInterval(timer);
    if (!isFilled(CONFIG.GOOGLE_CLIENT_ID)) {
      setStatus('請先把 app.js 裡的 Client ID 與試算表 ID 填好。', 'warn');
      return;
    }

    state.tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: CONFIG.GOOGLE_CLIENT_ID,
      scope: CONFIG.SHEETS_SCOPE,
      callback: (response) => {
        if (response.error) {
          setStatus(`授權失敗：${response.error}`, 'warn');
          return;
        }
        state.accessToken = response.access_token;
        setAuthenticated(true);
        afterLogin();
      },
    });

    setStatus('Google 驗證模組已載入，請點「登入 Google」。', 'ok');
  }, 100);
}

function wireEvents() {
  els.btnAuth.addEventListener('click', () => {
    if (!state.tokenClient) {
      setStatus('尚未載入 Google 授權模組。', 'warn');
      return;
    }
    state.tokenClient.requestAccessToken({ prompt: 'consent' });
  });

  els.btnRefresh.addEventListener('click', refreshAllData);
  els.btnSignOut.addEventListener('click', signOut);
  els.entryForm.addEventListener('submit', handleSubmit);

  els.mainCategory.addEventListener('change', updateFormHelpers);
  els.monthFilter.addEventListener('change', renderDashboard);
}

function afterLogin() {
  els.btnRefresh.disabled = false;
  els.btnSignOut.disabled = false;
  els.btnSave.disabled = false;
  setStatus('已登入，開始讀取欄位表與記帳資料。', 'ok');
  refreshAllData();
}

function signOut() {
  state.accessToken = '';
  setAuthenticated(false);
  els.btnRefresh.disabled = true;
  els.btnSignOut.disabled = true;
  els.btnSave.disabled = true;
  setStatus('已清除目前授權，若要繼續請重新登入。', 'warn');
  renderEmptyState();
}

function setAuthenticated(isOn) {
  els.authBadge.textContent = isOn ? '已登入' : '未登入';
  els.authBadge.className = `badge ${isOn ? 'badge-success' : 'badge-warn'}`;
  els.btnAuth.textContent = isOn ? '重新授權' : '登入 Google';
}

function setStatus(message, tone = 'info') {
  els.statusMsg.textContent = message;
  els.statusMsg.className = tone === 'ok' ? 'muted badge-success-text' : 'muted';
}

async function refreshAllData() {
  try {
    setStatus('正在讀取欄位表與記帳紀錄...', 'info');
    const [fields, records] = await Promise.all([
      fetchFieldTable(),
      fetchRecords(),
    ]);

    state.fields = fields.length ? fields : fallbackFields;
    state.fieldMap = buildFieldMap(state.fields);
    state.paymentMethods = [...new Set(state.fields.map((row) => row.payment).filter(Boolean))];

    renderFieldTable(state.fields);
    populateCategorySelect(Object.keys(CATEGORY_TO_AMOUNT_KEY));
    populatePaymentMethods(state.paymentMethods.length ? state.paymentMethods : ['現金', '信用卡', '銀行轉帳', '電子支付', '自動扣款']);
    updateFormHelpers();

    state.records = records;
    state.currentMonth = getMonthKey(new Date());
    if (!els.monthFilter.value) els.monthFilter.value = state.currentMonth;
    renderDashboard();
    setStatus('資料已更新完成。', 'ok');
  } catch (error) {
    console.error(error);
    setStatus(`讀取失敗：${error.message}`, 'warn');
  }
}

async function handleSubmit(event) {
  event.preventDefault();

  if (!state.accessToken) {
    setStatus('請先登入 Google。', 'warn');
    return;
  }

  const dateValue = els.entryDate.value;
  const mainCategory = els.mainCategory.value;
  const subCategory = els.subCategory.value;
  const paymentMethod = els.paymentMethod.value;
  const amount = Number(els.amount.value);
  const note = els.note.value.trim();

  if (!dateValue || !mainCategory || !subCategory || !paymentMethod || !amount) {
    setStatus('請把日期、分類、支付方式與金額填完整。', 'warn');
    return;
  }

  const nextId = buildNextId(dateValue, state.records);
  const row = buildRow({
    id: nextId,
    dateValue,
    mainCategory,
    subCategory,
    paymentMethod,
    amount,
    note,
  });

  try {
    await appendRow(row);
    setStatus(`已成功寫入：${nextId}`, 'ok');
    els.entryForm.reset();
    els.entryDate.value = dateValue;
    updateFormHelpers();
    await refreshAllData();
  } catch (error) {
    console.error(error);
    setStatus(`寫入失敗：${error.message}`, 'warn');
  }
}

function buildRow({ id, dateValue, mainCategory, subCategory, paymentMethod, amount, note }) {
  const row = Array(11).fill('');
  row[0] = id;
  row[1] = formatDateForSheet(dateValue);
  row[2] = mainCategory;
  row[3] = subCategory;
  row[9] = paymentMethod;
  row[10] = note;

  const amountKey = CATEGORY_TO_AMOUNT_KEY[mainCategory];
  const amountIndex = {
    '收入': 4,
    '必要支出': 5,
    '想要支出': 6,
    '投資': 7,
    '儲蓄': 8,
  }[amountKey];

  row[amountIndex] = amount;

  return row;
}

async function fetchFieldTable() {
  const range = `${CONFIG.FIELD_SHEET}!A2:C`;
  const data = await fetchSheetValues(range);
  return data
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
    .map((row) => ({
      main: String(row[0] ?? '').trim(),
      subs: String(row[1] ?? '')
        .split('、')
        .map((s) => s.trim())
        .filter(Boolean),
      payment: String(row[2] ?? '').trim(),
    }))
    .filter((row) => row.main);
}

async function fetchRecords() {
  const range = `${CONFIG.RECORD_SHEET}!A2:K`;
  const data = await fetchSheetValues(range);
  return data
    .filter((row) => row.some((cell) => String(cell ?? '').trim() !== ''))
    .map((row) => normalizeRecord(row))
    .sort((a, b) => (a.sortDate < b.sortDate ? 1 : -1));
}

function normalizeRecord(row) {
  const id = String(row[0] ?? '').trim();
  const dateRaw = String(row[1] ?? '').trim();
  const mainCategory = String(row[2] ?? '').trim();
  const subCategory = String(row[3] ?? '').trim();
  const paymentMethod = String(row[9] ?? '').trim();
  const note = String(row[10] ?? '').trim();

  const amount =
    toNumber(row[4]) ||
    toNumber(row[5]) ||
    toNumber(row[6]) ||
    toNumber(row[7]) ||
    toNumber(row[8]);

  const sortDate = parseSortDate(id, dateRaw);

  return {
    id,
    date: dateRaw,
    mainCategory,
    subCategory,
    amount,
    paymentMethod,
    note,
    sortDate,
    monthKey: getMonthKey(sortDate),
  };
}

function buildFieldMap(fields) {
  const map = {};
  fields.forEach((row) => {
    map[row.main] = row.subs;
  });
  return map;
}

function populateCategorySelect(categories) {
  els.mainCategory.innerHTML = '';
  categories.forEach((category) => {
    const option = document.createElement('option');
    option.value = category;
    option.textContent = category;
    els.mainCategory.appendChild(option);
  });
}

function populatePaymentMethods(methods) {
  els.paymentMethod.innerHTML = '';
  methods.forEach((method) => {
    const option = document.createElement('option');
    option.value = method;
    option.textContent = method;
    els.paymentMethod.appendChild(option);
  });
}

function updateFormHelpers() {
  const main = els.mainCategory.value || '收入';
  const subs = state.fieldMap[main] || fallbackFields.find((x) => x.main === main)?.subs || [];
  els.subCategory.innerHTML = '';
  subs.forEach((sub) => {
    const option = document.createElement('option');
    option.value = sub;
    option.textContent = sub;
    els.subCategory.appendChild(option);
  });

  if (!subs.length) {
    const option = document.createElement('option');
    option.value = '';
    option.textContent = '請先完成欄位表設定';
    els.subCategory.appendChild(option);
  }
}

function renderFieldTable(fields) {
  els.fieldTableBody.innerHTML = '';
  fields.forEach((row) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(row.main)}</td>
      <td>${escapeHtml((row.subs || []).join('、'))}</td>
      <td>${escapeHtml(row.payment || '')}</td>
    `;
    els.fieldTableBody.appendChild(tr);
  });
}

function renderDashboard() {
  const month = els.monthFilter.value || getMonthKey(new Date());
  els.monthLabel.textContent = month.replace('-', '年') + '月';

  const monthRecords = state.records.filter((r) => r.monthKey === month);
  const summary = calcSummary(monthRecords);
  renderSummary(summary);
  renderBreakdown(summary.categoryTotals, summary.totalExpense);
  renderRecords(monthRecords.slice(0, 50));
}

function renderEmptyState() {
  renderSummary({
    income: 0,
    expense: 0,
    saving: 0,
    investment: 0,
    net: 0,
    categoryTotals: {},
    totalExpense: 0,
  });
  els.categoryBreakdown.innerHTML = '<p class="muted">登入後會顯示本月分類占比。</p>';
  els.recordsBody.innerHTML = '<tr><td colspan="7" class="muted">尚未載入資料。</td></tr>';
  els.monthLabel.textContent = '--';
}

function renderSummary(summary) {
  const items = [
    ['收入', summary.income],
    ['支出', summary.expense],
    ['投資', summary.investment],
    ['儲蓄', summary.saving],
    ['淨額', summary.net],
  ];

  els.summaryGrid.innerHTML = '';
  items.forEach(([label, value]) => {
    const div = document.createElement('div');
    div.className = 'metric';
    div.innerHTML = `<div class="label">${label}</div><div class="value">${formatMoney(value)}</div>`;
    els.summaryGrid.appendChild(div);
  });
}

function renderBreakdown(categoryTotals, totalExpense) {
  const entries = Object.entries(categoryTotals)
    .filter(([, value]) => value > 0)
    .sort((a, b) => b[1] - a[1]);

  if (!entries.length) {
    els.categoryBreakdown.innerHTML = '<p class="muted">本月沒有可顯示的分類資料。</p>';
    return;
  }

  els.categoryBreakdown.innerHTML = '';
  entries.forEach(([category, amount]) => {
    const percent = totalExpense ? Math.round((amount / totalExpense) * 100) : 0;
    const wrap = document.createElement('div');
    wrap.className = 'break-item';
    wrap.innerHTML = `
      <strong>${escapeHtml(category)}</strong>
      <div class="bar"><span style="width:${Math.max(percent, 3)}%"></span></div>
      <strong>${percent}%</strong>
    `;
    els.categoryBreakdown.appendChild(wrap);
  });
}

function renderRecords(records) {
  els.recordsBody.innerHTML = '';
  if (!records.length) {
    els.recordsBody.innerHTML = '<tr><td colspan="7" class="muted">本月沒有紀錄。</td></tr>';
    return;
  }

  records.forEach((r) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${escapeHtml(r.id)}</td>
      <td>${escapeHtml(r.date)}</td>
      <td>${escapeHtml(r.mainCategory)}</td>
      <td>${escapeHtml(r.subCategory)}</td>
      <td>${formatMoney(r.amount)}</td>
      <td>${escapeHtml(r.paymentMethod)}</td>
      <td>${escapeHtml(r.note)}</td>
    `;
    els.recordsBody.appendChild(tr);
  });
}

function calcSummary(records) {
  const summary = {
    income: 0,
    expense: 0,
    saving: 0,
    investment: 0,
    net: 0,
    categoryTotals: {},
    totalExpense: 0,
  };

  records.forEach((r) => {
    const amount = Number(r.amount) || 0;

    if (r.mainCategory === '收入') summary.income += amount;
    if (r.mainCategory === '儲蓄') summary.saving += amount;
    if (r.mainCategory === '投資') summary.investment += amount;

    if (r.mainCategory === '必要支出' || r.mainCategory === '想要支出') {
      summary.expense += amount;
      summary.totalExpense += amount;
      summary.categoryTotals[r.subCategory || r.mainCategory] =
        (summary.categoryTotals[r.subCategory || r.mainCategory] || 0) + amount;
    }

    summary.net += amountSigned(r.mainCategory, amount);
  });

  return summary;
}

function amountSigned(mainCategory, amount) {
  if (mainCategory === '收入') return amount;
  if (mainCategory === '必要支出' || mainCategory === '想要支出' || mainCategory === '投資' || mainCategory === '儲蓄') return -amount;
  return 0;
}

function buildNextId(dateValue, records) {
  const day = dateValue.replaceAll('-', '');
  const sameDay = records.filter((r) => {
    const source = r.id.match(/^TX-(\d{8})-(\d{3})$/);
    return source && source[1] === day;
  });

  const next = sameDay.length + 1;
  return `TX-${day}-${String(next).padStart(3, '0')}`;
}

async function appendRow(row) {
  const range = `${CONFIG.RECORD_SHEET}!A:K`;
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(CONFIG.SPREADSHEET_ID)}/values/${encodeURIComponent(range)}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${state.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ values: [row] }),
  });

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  return response.json();
}

async function fetchSheetValues(range) {
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(CONFIG.SPREADSHEET_ID)}/values/${encodeURIComponent(range)}`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${state.accessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error(await readError(response));
  }

  const json = await response.json();
  return json.values || [];
}

function readError(response) {
  return response.text().then((text) => {
    try {
      const parsed = JSON.parse(text);
      return parsed.error?.message || response.statusText || '未知錯誤';
    } catch {
      return response.statusText || text || '未知錯誤';
    }
  });
}

function formatMoney(value) {
  const n = Number(value) || 0;
  return new Intl.NumberFormat('zh-TW').format(n);
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function toISODate(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function formatDateForSheet(dateValue) {
  return dateValue;
}

function parseSortDate(id, dateRaw) {
  const idMatch = String(id).match(/^TX-(\d{8})-/);
  if (idMatch) {
    const y = idMatch[1].slice(0, 4);
    const m = idMatch[1].slice(4, 6);
    const d = idMatch[1].slice(6, 8);
    return new Date(`${y}-${m}-${d}T00:00:00`);
  }

  if (/^\d{1,2}\/\d{1,2}$/.test(dateRaw)) {
    const [m, d] = dateRaw.split('/').map(Number);
    return new Date(`2026-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T00:00:00`);
  }

  const parsed = new Date(dateRaw);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function getMonthKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function isFilled(value) {
  return typeof value === 'string' && value.trim() && !value.includes('請填入');
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
