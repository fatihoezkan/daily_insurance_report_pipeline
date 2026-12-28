
      'use strict';

const reportData = JSON.parse(document.getElementById('report-data').textContent);
const byId = id => document.getElementById(id),
  escapeHtml = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  } [c]));
const formatNumber = (n, d = 0) => new Intl.NumberFormat('en-US', {
    minimumFractionDigits: d,
    maximumFractionDigits: d
  }).format(n),
  formatMoney = n => formatNumber(n / 100, 2),
  formatPercent = n => n === null ? '—' : formatNumber(n, 1) + '%';
const formatDate = d => new Date(d + 'T12:00:00').toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  }),
  formatShortDate = d => d.slice(5, 7) + '/' + d.slice(8, 10);
const formatCompact = (n, currency = true) => {
  const v = currency ? n / 100 : n;
  const abs = Math.abs(v);
  const units = [{scale:1,label:'',digits:currency?2:0}, {scale:1e3,label:'K',digits:1},
    {scale:1e6,label:'M',digits:2}, {scale:1e9,label:'B',digits:2}, {scale:1e12,label:'T',digits:2}];
  let index = 0;
  while (index < units.length - 1 && abs >= units[index + 1].scale) index++;

  if (index < units.length - 1 && Number((abs / units[index].scale).toFixed(units[index].digits)) >= 1000) index++;
  const unit = units[index], suffix = [unit.label, currency ? 'TRY' : ''].filter(Boolean).join(' ');
  return formatNumber(v / unit.scale, unit.digits) + (suffix ? '<small>' + suffix + '</small>' : '');
};
const formatMetric = (n, key) => key === 'count' ? formatNumber(n) : formatMoney(n) + ' TRY';
const sumRows = rows => rows.reduce((a, r) => {
  for (const k of ['premium', 'commission', 'count']) a[k] += r[k];
  return a
}, {
  premium: 0,
  commission: 0,
  count: 0
});
const uniqueValues = (rows, key) => [...new Set(rows.map(r => r[key]).filter(Boolean))].sort((a,
  b) => a.localeCompare(b, 'en'));
const reportDayCache = new Map();
function reportDay(date) {
  if (reportDayCache.has(date)) return reportDayCache.get(date);
  const day = new Date(date + 'T12:00:00Z');
  const weekday = day.getUTCDay();
  if (weekday === 6 || weekday === 0) day.setUTCDate(day.getUTCDate() + (weekday === 6 ? 2 : 1));
  const result = day.toISOString().slice(0, 10);
  reportDayCache.set(date, result);
  return result;
}
const allDaily = [...reportData.history, ...reportData.daily],
  transactionDates = uniqueValues(allDaily, 'date'),
  dates = [...new Set(transactionDates.map(reportDay))].sort();
const groupDates = date => transactionDates.filter(day => reportDay(day) === date);
const groupHasDetail = date => groupDates(date).every(day => reportData.meta.detailDates.includes(day));
const reportDayLabel = date => formatDate(date) + (new Date(date + 'T12:00:00Z').getUTCDay() === 1 ? ' (Sat–Mon)' : '');
const selectedDates = new Set([reportDay(reportData.meta.latest)]);
const selectedDate = () => selectedDates.size === 1 ? [...selectedDates][0] : '';
const dateSelectionLabel = () => selectedDates.size ? [...selectedDates].sort().map(reportDayLabel).join(', ') : 'No day selected';
const dateScopeLabel = () => selectedDates.size > 3 ? selectedDates.size + ' days selected' : dateSelectionLabel();
function selectReportDate(date) {
  selectedDates.clear();
  selectedDates.add(reportDay(date));
  byId('mode').value = 'daily';
  page = 1;
}
function renderDateOptions() {
  const query = byId('dateSearch').value.trim().toLocaleLowerCase('en');
  byId('dateOptions').innerHTML = dates.slice().reverse()
    .filter(date => (reportDayLabel(date) + ' ' + date).toLocaleLowerCase('en').includes(query))
    .map(date => '<label class="filter-option"><input type="checkbox" value="' + date + '"' +
      (selectedDates.has(date) ? ' checked' : '') + '><span>' + escapeHtml(reportDayLabel(date)) + '</span></label>')
    .join('') || '<p class="filter-empty">No matching days.</p>';
}
let dimension = 'product',
  sort = 'premium',
  direction = -1,
  page = 1,
  tableRows = [],
  filtered = [],
  currentTotal = {},
  detailAvailable = true;
const metricLabel = {
  premium: 'Premium',
  commission: 'Commission',
  count: 'Policy count'
};

const selections = { company: new Set(), product: new Set(), region: new Set(), channel: new Set(), branch: new Set() };
const filterLabels = { company: 'Insurer', product: 'Product', branch: 'Branch', region: 'Region', channel: 'Sales channel' };
const filterValues = { company: [], product: [], branch: [], region: [], channel: [] };
let fullView = false;

const detailFilterActive = () => ['branch', 'region', 'channel'].some(key => selections[key].size);
const dimensionNames = { product: 'Product', company: 'Insurer', branch: 'Branch', region: 'Region', channel: 'Sales channel' };
function branchLabel(name) {
  const row = allDaily.find(r => r.branch === name);
  return row?.branchCode ? row.branchCode + ' · ' + row.branchName : name;
}

function selectionText(key) {
  return [...selections[key]].join(', ');
}

function toggleSelection(key, value) {
  const selected = selections[key];
  selected.has(value) ? selected.delete(value) : selected.add(value);
  if (key === 'region' || key === 'channel') {
    const available = new Set(baseRows().filter(r => matches(r, 'branch')).map(r => r.branch));
    for (const branch of selections.branch) if (!available.has(branch)) selections.branch.delete(branch);
  }
  page = 1;
  render();
}

function renderFilterOptions(key) {
  const query = byId(key + 'Search').value.trim().toLocaleLowerCase('en');
  const values = filterValues[key].filter(value => (key === 'branch' ? branchLabel(value) : value).toLocaleLowerCase('en').includes(query));
  byId(key + 'Options').innerHTML = values.map(value =>
    '<label class="filter-option"><input type="checkbox" data-filter="' + key +
    '" value="' + escapeHtml(value) + '"' + (selections[key].has(value) ? ' checked' : '') + (key === 'channel' && !baseRows().some(r => r.channel === value) ? ' disabled' : '') +
    '><span>' + escapeHtml(key === 'branch' ? branchLabel(value) : value) + (key === 'channel' && !baseRows().some(r => r.channel === value) ? ' · no separate data' : '') + '</span></label>'
  ).join('') || '<p class="filter-empty">No matches.</p>';
}

function renderFilters(base) {
  if (!detailAvailable) for (const key of ['branch', 'region', 'channel']) selections[key].clear();
  for (const key of Object.keys(selections)) {

    const available = uniqueValues(key === 'branch' ? base.filter(r => matches(r, 'branch')) : base, key);
    const unavailable = ['branch', 'region', 'channel'].includes(key) && !detailAvailable;
    for (const value of selections[key]) if (!available.includes(value)) selections[key].delete(value);
    filterValues[key] = key === 'channel' && detailAvailable ? [...new Set(['Branch', 'Digital', 'Call center', ...available])] : available;
    const count = selections[key].size;
    byId(key + 'Summary').textContent = unavailable ? 'No details' :
      count ? count + ' selected' : 'All';
    byId(key + 'Picker').classList.toggle('has-selection', count > 0);
    byId(key + 'Search').disabled = unavailable;
    const picker = byId(key + 'Picker');
    picker.classList.toggle('is-disabled', unavailable);
    picker.querySelector('summary').setAttribute('aria-disabled', String(unavailable));
    picker.querySelector('summary').tabIndex = unavailable ? -1 : 0;
    if (unavailable) picker.open = false;
    renderFilterOptions(key);
  }
  byId('activeFilters').innerHTML = Object.keys(selections).flatMap(key =>
    [...selections[key]].map(value => '<button class="filter-chip" data-' + key + '="' +
      escapeHtml(value) + '" aria-label="' + escapeHtml(filterLabels[key] + ': ' + value + ', deselect') +
      '"><span>' + filterLabels[key] + ': ' + escapeHtml(value) + '</span><b aria-hidden="true">×</b></button>')
  ).join('') || '<span class="filter-hint">Select multiple regions, channels or branches.</span>';
}

function baseRows() {
  return byId('mode').value === 'cumulative' ? reportData.cumulative : byId('mode').value ===
    'period' ? reportData.daily : allDaily.filter(r => selectedDates.has(reportDay(r.date)))
}

function matches(r, ignore = '') {
  return Object.keys(selections).every(k => k === ignore || !selections[k].size || selections[k].has(r[k]))
}

function group(rows, key) {
  const map = new Map();
  for (const r of rows) {
    const name = r[key];
    if (!name) continue;
    if (!map.has(name)) map.set(name, {
      name,
      premium: 0,
      commission: 0,
      count: 0
    });
    const a = map.get(name);
    for (const k of ['premium', 'commission', 'count']) a[k] += r[k]
  }
  return [...map.values()].map(r => ({
    ...r,
    rate: r.premium ? r.commission / r.premium * 100 : null
  }))
}

function render() {
  const cum = byId('mode').value === 'cumulative',
    period = byId('mode').value === 'period';
  byId('dateSummary').textContent = cum ? 'Choose a day' : period ? 'Reporting period' :
    selectedDates.size === 1 ? reportDayLabel(selectedDate()) : selectedDates.size + ' report days selected';
  byId('dateSummary').title = dateSelectionLabel();
  byId('datePicker').classList.toggle('has-selection', !cum && !period && selectedDates.size > 0);
  renderDateOptions();
  detailAvailable = !cum && (period || (selectedDates.size > 0 &&
    [...selectedDates].every(groupHasDetail)));
  const base = baseRows();
  renderFilters(base);
  byId('branchQuickSearch').disabled = !detailAvailable;
  byId('allBranches').disabled = !detailAvailable;
  for (const id of ['branchTab', 'regionTab', 'channelTab']) byId(id).disabled = !detailAvailable;
  if (!detailAvailable && dimension === 'branch' && !fullView) dimension = 'product';
  filtered = base.filter(r => matches(r));
  currentTotal = sumRows(filtered);
  const total = currentTotal;
  byId('context').innerHTML = '<b>' + escapeHtml(cum ? 'Year to date' : period ? formatDate(
      reportData.meta.period.start) + ' – ' + formatDate(reportData.meta.period.end) : dateScopeLabel()) + '</b> <span> / ' + escapeHtml(selectionText('company') ||
    'All insurers') + '</span>';
  byId('coverage').textContent = uniqueValues(filtered, 'product').length + ' product · ' + (
    detailAvailable ? uniqueValues(filtered, 'branch').length + ' branch' : 'Summary data');
  byId('premiumValue').innerHTML = formatCompact(total.premium);
  byId('commissionValue').innerHTML = formatCompact(total.commission);
  byId('countValue').textContent = formatNumber(total.count);
  byId('rateValue').textContent = formatPercent(total.premium ? total.commission / total.premium *
    100 : null);
  byId('premiumValue').title = formatMoney(total.premium) + ' TRY';
  byId('commissionValue').title = formatMoney(total.commission) + ' TRY';
  const available = detailFilterActive() ? dates.filter(groupHasDetail) : dates;
  const idx = available.indexOf(selectedDate()),
    prevDate = idx > 0 ? available[idx - 1] : null;
  const comparisonBlocked = [...groupDates(selectedDate()), ...groupDates(prevDate)]
    .some(date => Boolean(reportData.meta.legacyNotes[date]));
  const comparison = reportData.meta.comparison;
  const businessComparison = comparison && !cum && (period ||
    selectedDate() === comparison.current.end);
  const previous = businessComparison ? sumRows(allDaily.filter(r =>
    r.date >= comparison.previous.start && r.date <= comparison.previous.end && matches(r))) : !cum && !period && !comparisonBlocked && prevDate ? sumRows(allDaily.filter(r =>
    reportDay(r.date) === prevDate && matches(r))) : null;
  for (const key of ['premium', 'commission', 'count']) {
    let text = cum ? 'Period unavailable' : period ? 'Selected ' + reportData.meta.period
      .days + ' calendar days in total' : selectedDates.size !== 1 ? selectedDates.size + ' selected report days in total' : comparisonBlocked ?
      'No comparable value' : !previous ? 'No prior data' :
      previous[key] === 0 ? 'Previous value was zero · ' + formatShortDate(prevDate) : '<span class="' +
      (total[key] >= previous[key] ? 'up' : 'down') + '">' + (total[key] >= previous[key] ? '+' :
        '') + formatNumber((total[key] / previous[key] - 1) * 100, 1) + '%</span> · ' +
      formatShortDate(prevDate) + ' comparison';
    if (businessComparison) {
      const label = comparison.previous.start === comparison.previous.end
        ? formatShortDate(comparison.previous.end)
        : formatShortDate(comparison.previous.start) + '–' + formatShortDate(comparison.previous.end) + ' (Monday group)';
      text = previous[key] === 0 ? 'Previous value was zero · ' + label
        : formatNumber((total[key] / previous[key] - 1) * 100, 1) + '% · ' + label + ' comparison';
    }
    if (cum && comparison) text = formatShortDate(comparison.cumulativeStart) + '–' + formatShortDate(comparison.cumulativeEnd) + ' · Demo data';
    byId(key + 'Delta').innerHTML = text;
  }
  byId('rateDelta').textContent = 'Total commission / total premium';
  const leaders = group(filtered, 'product').sort((a, b) => b.commission - a.commission);
  const lead = leaders[0];
  byId('insight').textContent = lead && total.count ?
    `${lead.name}, ${formatMoney(lead.commission)} TRY in commission leads the selection. Total ${formatNumber(total.count)} policies · Average premium ${formatMoney(total.premium/total.count)} TRY.` :
    'Reset filters to view results.';
  renderCompanies(base);
  renderRanks('products', group(base.filter(r => matches(r, 'product')), 'product'), 'product');
  renderBranches();
  byId('branchCount').textContent = detailAvailable ? uniqueValues(filtered, 'branch').length +
    ' BRANCH' : 'SUMMARY';
  if (!detailAvailable) byId('branches').innerHTML =
    '<div class="empty">View branches in the daily report.</div>';
  renderTrend(cum);
  renderTable();
  document.dispatchEvent(new Event('report:filtered'));
  byId('footerInfo').textContent = 'Latest data · ' + formatDate(reportData.meta.latest) +
    ' · Data embedded in this file';
}

function renderCompanies(base) {
  const key = byId('metric').value;
  const rows = group(base.filter(r => matches(r, 'company')), 'company').sort((a, b) => b[key] - a[
    key]);
  const total = rows.reduce((a, r) => a + r[key], 0);
  const colors = ['#FCB000', '#050505', '#a4a4ac', '#d3d3d8'];
  byId('companyCount').textContent = rows.length + ' INSURER';
  byId('companySub').textContent = metricLabel[key] + ' breakdown before insurer filtering';
  byId('companies').innerHTML = rows.length ? rows.map((r, i) => {
    const share = total ? r[key] / total * 100 : 0;
    return '<button class="company-item" data-company="' + escapeHtml(r.name) +
      '" aria-pressed="' + (selections.company.has(r.name)) +
      '"><div class="company-head"><span>' + escapeHtml(r.name) + '</span><strong>' +
      formatPercent(share) + '</strong></div><div class="track"><i style="width:' + Math.max(0,
        Math.min(100, share)) + '%;background:' + colors[i % 4] +
      '"></i></div><div class="company-sub"><span>' + formatNumber(r.count) +
      ' policies</span><span>' + formatMetric(r[key], key) + '</span></div></button>'
  }).join('') : '<div class="empty">No insurer data.</div>'
}

function renderBranches() {
  const query = byId('branchQuickSearch').value.trim().toLocaleLowerCase('en');
  const rows = group(baseRows().filter(r => matches(r, 'branch')), 'branch')
    .filter(r => branchLabel(r.name).toLocaleLowerCase('en').includes(query));
  renderRanks('branches', rows, 'branch');
}

function renderRanks(id, rows, key) {
  const metric = byId('metric').value;
  rows.sort((a, b) => b[metric] - a[metric]);
  const max = Math.max(0, ...rows.map(r => r[metric]));
  byId(id).innerHTML = rows.length ? rows.slice(0, 6).map((r, i) =>
    '<button class="rank-row" data-' + key + '="' + escapeHtml(r.name) +
    '" aria-pressed="' + selections[key].has(r.name) + '"><span class="rank-number">' + String(i + 1) +
    '</span><span><span class="rank-name" title="' + escapeHtml(r.name) + '">' + escapeHtml(r
      .name) + '</span><span class="track"><i style="width:' + (max ? Math.max(0, r[metric] /
      max * 100) : 0) + '%"></i></span></span><span class="rank-formatMoney">' + (metric ===
      'count' ? formatNumber(r[metric]) : formatNumber(r[metric] / 100, 0) + ' TRY') +
    '</span></button>').join('') : '<div class="empty">No matching records.</div>'
}

function renderTrend(cum) {
  if (cum) {
    byId('trend').innerHTML =
      '<div class="empty">View trends in the daily report.</div>';
    byId('trendSub').textContent = 'Cumulative summary';
    byId('trendNote').textContent = 'Daily trend unavailable.';
    return
  }
  const metric = byId('metric').value,
    seriesDates = detailFilterActive() ? dates.filter(groupHasDetail) : dates;
  const series = seriesDates.map(date => ({
    date,
    value: sumRows(allDaily.filter(r => reportDay(r.date) === date && matches(r)))[metric]
  }));
  byId('trendSub').textContent = metricLabel[metric] + ' · ' + series.length + ' report days available';
  byId('trendNote').textContent = detailFilterActive() ?
    'Branch history covers available reporting days.' :
    'Select a point to view that day.';
  if (series.length === 1) {
    byId('trend').innerHTML =
      '<div class="empty">More days are needed to show a trend.</div>';
    return
  }
  if (!series.length) {
    byId('trend').innerHTML = '<div class="empty">No dates available.</div>';
    return
  }
  const w = 740,
    h = 240,
    left = 62,
    right = 15,
    top = 15,
    bottom = 30,
    plotW = w - left - right,
    plotH = h - top - bottom;
  const min = Math.min(0, ...series.map(x => x.value)),
    max = Math.max(1, ...series.map(x => x.value)),
    range = max - min;
  const xy = (s, i) => [left + (series.length === 1 ? plotW / 2 : i / (series.length - 1) * plotW),
    top + (max - s.value) / range * plotH
  ];
  let svg = '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + escapeHtml(
      metricLabel[metric]) + ' daily trend"><title>' + escapeHtml(metricLabel[metric]) +
    ' daily trend</title>';
  for (let j = 0; j <= 4; j++) {
    const value = min + range * j / 4,
      y = top + plotH - j / 4 * plotH;
    const amount = metric === 'count' ? value : value / 100;
    const label = Math.abs(amount) >= 1e6 ? formatNumber(amount / 1e6, 1) + ' M' : Math.abs(
      amount) >= 1e3 ? formatNumber(amount / 1e3, 0) + ' K' : formatNumber(amount, 0);
    svg += '<line x1="' + left + '" x2="' + (w - right) + '" y1="' + y + '" y2="' + y +
      '" stroke="#ededf1" stroke-dasharray="3 5"/><text x="' + (left - 10) + '" y="' + (y + 4) +
      '" text-anchor="end" fill="#656560" font-size="10">' + escapeHtml(label) + '</text>'
  }
  const points = series.map(xy);
  const path = points.map((p, i) => (i ? 'L' : 'M') + p.join(',')).join(' ');
  svg += '<path d="' + path + ' L' + points.at(-1)[0] + ',' + (top + plotH) + ' L' + points[0][0] +
    ',' + (top + plotH) + ' Z" fill="#FCB000" opacity=".09"/><path d="' + path +
    '" fill="none" stroke="#FCB000" stroke-width="3" stroke-linejoin="round"/>';
  series.forEach((s, i) => {
    const [x, y] = points[i], selected = byId('mode').value === 'daily' && selectedDates.has(s.date);
    svg += '<g class="date-point" data-date="' + s.date +
      '" tabindex="0" role="button" aria-label="' + escapeHtml(reportDayLabel(s.date) + ', ' +
        formatMetric(s.value, metric)) + '"><title>' + escapeHtml(reportDayLabel(s.date) + ' · ' +
        formatMetric(s.value, metric)) + '</title><circle cx="' + x + '" cy="' + y + '" r="' + (
        selected ? 5 : 3) + '" fill="' + (selected ? '#050505' : '#FCB000') + '"/><circle cx="' + x + '" cy="' + y +
      '" r="11" fill="transparent"/></g>';
    if (i === 0 || i === series.length - 1 || i % Math.max(1, Math.ceil(series.length / 7)) ===
      0) svg += '<text x="' + x + '" y="' + (h - 8) +
      '" text-anchor="middle" fill="#656560" font-size="10">' + formatShortDate(s.date) +
      '</text>'
  });
  byId('trend').innerHTML = svg + '</svg>';
}

function renderTable() {
  if (fullView) byId('detailTitle').textContent = ({ product: 'All products', company: 'All insurers', branch: 'All branches', region: 'Regions', channel: 'Sales channels' })[dimension];
  document.querySelectorAll('[data-sort]').forEach(button => {
    const active = button.dataset.sort === sort;
    button.closest('th').setAttribute('aria-sort', active ? (direction === 1 ? 'ascending' : 'descending') : 'none');
    button.title = 'Sort by this column';
  });
  document.querySelectorAll('[data-dimension]').forEach(b => {
    b.classList.toggle('active', b.dataset.dimension === dimension);
    b.setAttribute('aria-pressed', b.dataset.dimension === dimension)
  });
  byId('nameHeader').textContent = dimensionNames[dimension] + '';
  const q = byId('search').value.trim().toLocaleLowerCase('en');
  tableRows = group(filtered, dimension).map(r => ({
    ...r,
    share: currentTotal.premium ? r.premium / currentTotal.premium * 100 : null
  })).filter(r => (dimension === 'branch' ? branchLabel(r.name) : r.name).toLocaleLowerCase('en').includes(q));
  tableRows.sort((a, b) => direction * (sort === 'name' ? a.name.localeCompare(b.name, 'en') : (a[
    sort] ?? -Infinity) - (b[sort] ?? -Infinity)));
  const pages = Math.max(1, Math.ceil(tableRows.length / 12));
  page = Math.max(1, Math.min(page, pages));
  const rows = tableRows.slice((page - 1) * 12, page * 12);
  byId('tableBody').innerHTML = rows.length ? rows.map(r =>
      '<tr><td><button class="row-link" aria-pressed="' + selections[dimension].has(r.name) + '" data-' + dimension + '="' + escapeHtml(r.name) + '">' +
      escapeHtml(dimension === 'branch' ? branchLabel(r.name) : r.name) + '</button>' + (dimension === 'branch' ? '<span class="branch-region">' + escapeHtml(filtered.find(row => row.branch === r.name)?.region || '') + '</span>' : '') + '</td><td>' + formatMoney(r.premium) + '</td><td>' +
      formatMoney(r.commission) + '</td><td>' + formatNumber(r.count) + '</td><td>' + formatPercent(
        r.rate) + '</td><td>' + formatPercent(r.share) + '</td></tr>').join('') :
    '<tr><td colspan="6" style="text-align:center;padding:40px">No results. Change filters or search terms.</td></tr>';
  const t = sumRows(tableRows);
  byId('tableFoot').innerHTML = '<tr><td>Total displayed</td><td>' + formatMoney(t
      .premium) + '</td><td>' + formatMoney(t.commission) + '</td><td>' + formatNumber(t.count) +
    '</td><td>' + formatPercent(t.premium ? t.commission / t.premium * 100 : null) + '</td><td>' +
    formatPercent(currentTotal.premium ? t.premium / currentTotal.premium * 100 : null) +
    '</td></tr>';
  byId('tableCount').textContent = tableRows.length + ' results' + (tableRows.length ? ' · ' + ((
    page - 1) * 12 + 1) + '–' + Math.min(page * 12, tableRows.length) + ' shown' : '');
  byId('pageInfo').textContent = page + ' / ' + pages;
  byId('prev').disabled = page === 1;
  byId('next').disabled = page === pages;
}

function reset() {
  Object.values(selections).forEach(selected => selected.clear());
  for (const id of ['search', 'branchQuickSearch', 'companySearch', 'productSearch', 'branchSearch', 'regionSearch', 'channelSearch', 'policySearch']) byId(id).value = '';
  page = 1;
  render();
}
for (const id of ['mode', 'metric']) byId(id).addEventListener('change', () => {
  page = 1;
  render();
});
byId('dateSearch').addEventListener('input', renderDateOptions);
byId('dateOptions').addEventListener('change', event => {
  const input = event.target.closest('input[type="checkbox"]');
  if (!input) return;
  input.checked ? selectedDates.add(input.value) : selectedDates.delete(input.value);
  byId('mode').value = 'daily';
  page = 1;
  render();
  [...byId('dateOptions').querySelectorAll('input')].find(item => item.value === input.value)?.focus();
});
byId('dateAll').onclick = () => {
  dates.forEach(date => selectedDates.add(date));
  byId('mode').value = 'daily';
  page = 1;
  render();
};
byId('dateLatest').onclick = () => { selectReportDate(reportData.meta.latest); render(); };
for (const key of Object.keys(selections)) {
  byId(key + 'Search').addEventListener('input', () => renderFilterOptions(key));
  byId(key + 'Options').addEventListener('change', event => {
    const input = event.target.closest('[data-filter]');
    if (!input) return;
    const value = input.value;
    toggleSelection(key, value);

    [...byId(key + 'Options').querySelectorAll('input')].find(item => item.value === value)?.focus();
  });
}
byId('branchQuickSearch').addEventListener('input', renderBranches);
document.addEventListener('click', event => {
  const clear = event.target.closest('[data-clear]');
  if (clear) { selections[clear.dataset.clear].clear(); page = 1; render(); }
  document.querySelectorAll('.filter-picker[open]').forEach(picker => {
    if (!picker.contains(event.target)) picker.open = false;
  });
  const open = event.target.closest('[data-open-view]');
  if (open) {
    const key = open.dataset.openView;
    selections[key].clear();
    byId('search').value = key === 'branch' ? byId('branchQuickSearch').value : '';
    location.hash = key === 'branch' ? 'branches' : 'products';
  }
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  document.querySelectorAll('.filter-picker[open]').forEach(picker => {
    picker.open = false;
    picker.querySelector('summary').focus();
  });
});
byId('backToReport').onclick = () => { location.hash = 'comparison'; };
byId('search').addEventListener('input', () => {
  page = 1;
  renderTable()
});
byId('reset').onclick = reset;
byId('prev').onclick = () => {
  page--;
  renderTable()
};
byId('next').onclick = () => {
  page++;
  renderTable()
};
document.addEventListener('click', e => {
  const target = e.target.closest(
    '[data-company],[data-product],[data-branch],[data-region],[data-channel],[data-date],[data-dimension],[data-sort]');
  if (!target) return;
  for (const k of Object.keys(selections))
    if (target.dataset[k] !== undefined) {
      if (k === 'region' && dimension === 'region') dimension = 'branch';
      toggleSelection(k, target.dataset[k]);
      return
    } if (target.dataset.date) {
    selectReportDate(target.dataset.date);
    page = 1;
    render()
  }
  if (target.dataset.dimension) {
    dimension = target.dataset.dimension;
    page = 1;
    renderTable()
  }
  if (target.dataset.sort) {
    direction = sort === target.dataset.sort ? -direction : -1;
    sort = target.dataset.sort;
    page = 1;
    renderTable()
  }
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-date]')) {
    e.preventDefault();
    e.target.dispatchEvent(new MouseEvent('click', {
      bubbles: true
    }))
  }
});
byId('printBtn').onclick = () => window.print();
byId('csvBtn').onclick = () => {
  const cell = v => '"' + String(typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? "'" + v : v)
    .replace(/"/g, '""') + '"';
  const lines = [
    ['View', byId('mode').value === 'daily' ? 'Daily' : byId('mode').value === 'period' ?
      'Reporting period' : 'Cumulative'
    ],
    ['Date', byId('mode').value === 'daily' ? dateSelectionLabel() : byId('mode').value ===
      'period' ? reportData.meta.period.start + ' / ' + reportData.meta.period.end :
      'Unspecified'
    ],
    ['Insurer', selectionText('company') || 'All'],
    ['Product', selectionText('product') || 'All'],
    ['Region', selectionText('region') || 'All'],
    ['Sales channel', selectionText('channel') || 'All'],
    ['Branch', selectionText('branch') || 'All'],
    ['Search', byId('search').value],
    [],
    ['Name', 'Premium (TRY)', 'Commission (TRY)', 'Policy count', 'Commission / premium (%)',
    'Premium share (%)'], ...tableRows.map(r => [dimension === 'branch' ? branchLabel(r.name) : r.name, (r.premium / 100).toFixed(2).replace('.',
        ','), (r.commission / 100).toFixed(2).replace('.', ','), r.count, r.rate === null ?
      '' : r.rate.toFixed(2).replace('.', ','), r.share === null ? '' : r.share.toFixed(2)
      .replace('.', ',')
    ])
  ];
  const blob = new Blob(['\ufeff' + lines.map(r => r.map(cell).join(';')).join('\r\n')], {
    type: 'text/csv;charset=utf-8'
  });
  const url = URL.createObjectURL(blob),
    a = document.createElement('a');
  a.href = url;
  a.download = 'Demo_Insurance_' + (byId('mode').value === 'daily' ? (selectedDate() || selectedDates.size + '_days') : byId('mode')
    .value === 'period' ? reportData.meta.period.start + '_' + reportData.meta.period.end :
    'birikimli') + '_' + dimension + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000)
};

byId('mode').value = reportData.meta.period.days > 1 ? 'period' : 'daily';
byId('latestDate').textContent = formatDate(reportData.meta.latest);
render();



const overviewMetrics = {
  premium: 'Premium amount (TRY)',
  commission: 'Bank commission (TRY)',
  count: 'Policy count',
};

function overviewComparisonDate() {
  if (reportData.meta.period.days !== 1) return null;
  return dates.filter(date => date < reportData.meta.period.start).at(-1) || null;
}

function overviewSources() {
  const comparison = reportData.meta.comparison;
  if (comparison) {
    return {
      current: reportData.daily,
      previous: allDaily.filter(row => row.date >= comparison.previous.start && row.date <= comparison.previous.end),
      cumulative: reportData.cumulative,
      previousDate: comparison.previous.end,
      canCompare: true,
    };
  }
  const previousDate = overviewComparisonDate();
  return {
    current: reportData.daily,
    previous: previousDate ? allDaily.filter(row => reportDay(row.date) === previousDate) : [],
    cumulative: reportData.cumulative,
    previousDate,
    canCompare: Boolean(previousDate && !groupDates(previousDate).some(date => reportData.meta.legacyNotes[date])),
  };
}

function overviewCompanies(sources) {
  const configured = reportData.overviewLayout.companies;
  const names = uniqueValues([
    ...sources.current,
    ...sources.previous,
    ...sources.cumulative,
  ], 'company');
  const extra = names
    .filter(name => !configured.some(company => company.name === name))
    .map(name => ({ name, rows: [], otherLabel: 'Other products', series: 'other' }));
  return [...configured, ...extra].filter(company => names.includes(company.name));
}

function overviewProductRows(company, sources) {
  const assignedIds = new Set(company.rows.flatMap(row => row.ids));
  const definitions = [
    ...company.rows,
    { label: company.otherLabel, other: true },
  ];

  return definitions.map(definition => {
    const selected = row => row.company === company.name && (
      definition.other ? !assignedIds.has(row.id) : definition.ids.includes(row.id)
    );
    const current = sources.current.filter(selected);
    const previous = sources.previous.filter(selected);
    const cumulative = sources.cumulative.filter(selected);
    return {
      label: definition.label,
      current: sumRows(current),
      previous: sumRows(previous),
      cumulative: sumRows(cumulative),
      hasRecords: current.length + previous.length + cumulative.length > 0,
    };
  }).filter(row => row.hasRecords);
}

function overviewValue(value, metric) {
  const exact = metric === 'count' ? formatNumber(value) + ' policies' : formatMoney(value) + ' TRY';
  return `<span class="summary-compact">${formatCompact(value, metric !== 'count').replace('<small>', ' <small>')}</span><small class="summary-exact">${exact}</small>`;
}

function overviewChange(current, previous, canCompare) {
  if (!canCompare || previous === 0) return '—';
  const difference = (current / previous - 1) * 100;
  const className = difference > 0 ? 'up' : difference < 0 ? 'down' : '';
  const prefix = difference > 0 ? '+' : '';
  return `<span class="${className}">${prefix}${formatNumber(difference, 1)}%</span>`;
}

function overviewCells(row, metrics, sources) {
  const cells = metrics.map(metric => `
    <td>${sources.previousDate ? overviewValue(row.previous[metric], metric) : '—'}</td>
    <td class="current-value">${overviewValue(row.current[metric], metric)}</td>
    <td>${overviewValue(row.cumulative[metric], metric)}</td>
    <td>${overviewChange(row.current[metric], row.previous[metric], sources.canCompare)}</td>
  `).join('');
  const commissionRate = row.current.premium
    ? row.current.commission / row.current.premium * 100
    : null;
  return cells + `<td>${formatPercent(commissionRate)}</td>`;
}

function renderExecutiveTable() {
  const sources = overviewSources();
  const selection = byId('summaryMetric').value;
  const metrics = selection === 'all' ? Object.keys(overviewMetrics) : [selection];
  const columns = 2 + metrics.length * 4;
  const period = reportData.meta.period;
  const currentLabel = period.days === 1
    ? formatShortDate(period.end)
    : `${formatShortDate(period.start)}–${formatShortDate(period.end)}`;
  const comparison = reportData.meta.comparison;
  const previousLabel = comparison && comparison.previous.start !== comparison.previous.end
    ? `${formatShortDate(comparison.previous.start)}–${formatShortDate(comparison.previous.end)} (Mon.)`
    : sources.previousDate
    ? formatShortDate(sources.previousDate)
    : 'Previous period';

  byId('executiveTable').classList.toggle('all-metrics', selection === 'all');
  byId('executiveSummaryHead').innerHTML = `
    <tr>
      <th rowspan="2" scope="col">Insurer / product grubu</th>
      ${metrics.map(metric => `<th colspan="4" scope="colgroup" class="metric-group">${overviewMetrics[metric]}</th>`).join('')}
      <th rowspan="2" scope="col">Commission / premium</th>
    </tr>
    <tr>
      ${metrics.map(() => `
        <th scope="col">${previousLabel}</th>
        <th scope="col">${currentLabel}${comparison && period.days > 1 ? ' (Mon.)' : ''}</th>
        <th scope="col">${comparison ? 'Year to date ' + formatShortDate(comparison.cumulativeEnd) + ' to' : 'Year to date'}</th>
        <th scope="col">Change</th>
      `).join('')}
    </tr>`;

  byId('executiveSummaryBody').innerHTML = overviewCompanies(sources).map(company => {
    const rows = overviewProductRows(company, sources);
    return `
      <tr class="company-group"><td colspan="${columns}">${escapeHtml(company.name)}</td></tr>
      ${rows.map(row => `<tr><td>${escapeHtml(row.label)}</td>${overviewCells(row, metrics, sources)}</tr>`).join('')}
    `;
  }).join('');

  const total = {
    current: sumRows(sources.current),
    previous: sumRows(sources.previous),
    cumulative: sumRows(sources.cumulative),
  };
  byId('executiveSummaryFoot').innerHTML = `
    <tr><td>Grand total</td>${overviewCells(total, metrics, sources)}</tr>`;
  byId('executiveScope').textContent = period.days === 1
    ? `${formatDate(period.end)} · All insurers`
    : `${formatDate(period.start)} – ${formatDate(period.end)} · All insurers`;
  if (comparison) byId('executiveScope').textContent += ' · Demo data · Monday includes the weekend';
}


function overviewChartSeries() {
  return [
    { key: 'total', label: 'Total', color: '#163c61', width: 3.5 },
    { key: 'hayat', label: 'Life', color: '#007f79', width: 2.5 },
    { key: 'elementer', label: 'General', color: '#c16b15', width: 2.5 },
    { key: 'katilim', label: 'Mutual', color: '#7756b3', width: 2.5 },
  ];
}

function overviewTimePoints(monthly) {
  const groups = new Map();
  const companySeries = new Map(reportData.overviewLayout.companies.map(c => [c.name, c.series]));
  for (const row of allDaily) {
    const date = monthly ? row.date.slice(0, 7) : reportDay(row.date);
    if (!groups.has(date)) {
      const label = monthly ? tdMonthLabel(date) : reportDayLabel(date);
      groups.set(date, { date, label, hayat: 0, elementer: 0, katilim: 0,
        total: 0, commission: 0, count: 0 });
    }
    const point = groups.get(date);
    point[companySeries.get(row.company)] += row.premium;
    point.total += row.premium;
    point.commission += row.commission;
    point.count += row.count;
  }
  return [...groups.values()].sort((a, b) => a.date.localeCompare(b.date));
}

let chartWidth = 0;
const monthlyPoints = overviewTimePoints(true);
const dailyPoints = overviewTimePoints(false);
const chartViewport = { monthly: true, start: 0, count: monthlyPoints.length };
let selectedChartPoint = monthlyPoints.length - 1;

function renderExecutiveChart(staticChart = false) {
  const monthly = staticChart || chartViewport.monthly;
  const allPoints = monthly ? monthlyPoints : dailyPoints;
  const count = staticChart ? allPoints.length : chartViewport.count;
  const start = staticChart ? 0 : Math.max(0, Math.min(chartViewport.start, allPoints.length - count));
  const points = allPoints.slice(start, start + count);
  if (!staticChart && (selectedChartPoint < start || selectedChartPoint >= start + count)) {
    selectedChartPoint = start + count - 1;
  }
  const series = overviewChartSeries();
  const legendTarget = staticChart ? 'staticLegend' : 'executiveLegend';
  const chartTarget = staticChart ? 'staticTimeChart' : 'executiveTimeChart';
  const width = staticChart || !chartWidth ? 1120 : Math.max(280, chartWidth);
  const compact = width < 560;
  const height = compact ? 290 : 370;
  const left = compact ? 52 : 76, right = compact ? 26 : 54, top = 36, bottom = 52;
  const plotWidth = width - left - right, baseline = height - bottom;
  const maxValue = Math.max(1, ...points.map(point => point.total)) / 100;
  const scale = 10 ** Math.floor(Math.log10(maxValue / 4));
  const step = [1, 2, 2.5, 5, 10].find(n => n * scale >= maxValue / 4) * scale;
  const x = index => left + plotWidth * index / Math.max(1, points.length - 1);
  const y = value => baseline - (baseline - top) * value / (step * 400);
  const spacing = plotWidth / Math.max(1, points.length - 1);
  const interval = Math.max(1, Math.ceil((compact ? 50 : 76) / spacing));
  const gradient = staticChart ? 'summaryFill' : 'timelineFill';
  const unit = step >= 1e6 ? 1e6 : step >= 1000 ? 1000 : 1;
  const suffix = unit === 1e6 ? 'M' : unit === 1000 ? 'K' : '';

  byId(legendTarget).innerHTML = series.map(item =>
    `<span><i style="--series-color:${item.color}"></i>${item.label}</span>`).join('');
  let graphic = `<svg viewBox="0 0 ${width} ${height}" font-family="Segoe UI, Arial, sans-serif"
    role="${staticChart ? 'img' : 'group'}" aria-label="${monthly ? 'Monthly' : 'Daily'} premiums in TRY">
    <defs><linearGradient id="${gradient}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#4b90ca" stop-opacity=".2"/>
      <stop offset="100%" stop-color="#4b90ca" stop-opacity=".015"/>
    </linearGradient></defs>
    <text x="${left}" y="17" fill="#536679" font-size="13" font-weight="600">TRY</text>`;
  for (let tick = 0; tick <= 4; tick++) {
    const position = y(tick * step * 100);
    const label = tick ? formatNumber(tick * step / unit, 2).replace(/\.?0+$/, '') + suffix : '0';
    graphic += `<line x1="${left}" x2="${width-right}" y1="${position}" y2="${position}" stroke="#dce5ed"/>
      <text x="${left-13}" y="${position+5}" text-anchor="end" fill="#536679" font-size="${compact ? 11 : 14}">${label}</text>`;
  }
  for (const item of series) {
    const path = points.map((point, index) =>
      `${index ? 'L' : 'M'}${x(index)},${y(point[item.key])}`).join(' ');
    if (item.key === 'total') {
      graphic += `<path d="${path} L${x(points.length-1)},${baseline} L${left},${baseline} Z" fill="url(#${gradient})"/>`;
    }
    graphic += `<path d="${path}" fill="none" stroke="${item.color}" stroke-width="${item.width}"
      stroke-linecap="round" stroke-linejoin="round"/>`;
  }

  points.forEach((point, index) => {
    const position = x(index);
    const selected = !staticChart && selectedChartPoint === start + index;
    const title = `${point.label} · ${formatMoney(point.total)} TRY`;
    const control = staticChart ? '' : `data-chart-point="${start + index}" tabindex="0" role="button" aria-pressed="${selected}"`;
    const label = monthly ? tdMonthLabel(point.date, true) : new Date(point.date + 'T12:00:00').toLocaleDateString('en-US', {month:'short', day:'numeric'});
    graphic += `<g class="${staticChart ? 'static-point' : 'date-point'}" ${control} aria-label="${escapeHtml(title)}">
      <title>${escapeHtml(title)}</title>
      <line class="timeline-guide" x1="${position}" x2="${position}" y1="${top}" y2="${baseline}"
        stroke="#7591ab" stroke-dasharray="4 4" opacity="${selected ? 1 : 0}"/>`;
    if (points.length <= 24 || selected) {
      for (const item of series) {
        const radius = item.key === 'total' ? 5 : 3.5;
        graphic += `<circle cx="${position}" cy="${y(point[item.key])}" r="${radius}"
          fill="${item.color}" stroke="white" stroke-width="1.8"/>`;
      }
    }
    if (index === points.length - 1 || (index % interval === 0 && points.length - 1 - index >= interval)) {
      graphic += `<text x="${position}" y="${baseline+30}" text-anchor="middle" fill="#40556b"
        font-size="${compact ? 11 : 14}" font-weight="${selected ? 700 : 500}">${escapeHtml(label)}</text>`;
    }
    if (!staticChart) {
      const half = Math.min(spacing / 2, 50);
      graphic += `<rect x="${position-half}" y="${top}" width="${half*2}" height="${baseline-top+38}" fill="transparent"/>`;
    }
    graphic += '</g>';
  });
  byId(chartTarget).innerHTML = graphic + '</svg>';
  if (staticChart) return;
  chartViewport.start = start;
  byId('chartWindow').textContent = monthly ? monthlyPoints[0].date.slice(0, 4) : `${points[0].label} – ${points.at(-1).label}`;
  byId('chartMonthly').setAttribute('aria-pressed', monthly);
  byId('chartDaily').setAttribute('aria-pressed', !monthly);
  byId('chartNavigation').hidden = monthly;
  byId('chartLeft').disabled = start === 0;
  byId('chartRight').disabled = start + count >= allPoints.length;
  byId('chartZoomIn').disabled = count <= 5;
  byId('chartZoomOut').disabled = count === allPoints.length;
  byId('chartReset').disabled = count === allPoints.length;
  renderChartDetail(allPoints[selectedChartPoint]);
}

function renderChartDetail(point) {
  const metrics = overviewChartSeries().map(item => ({
    label: item.label + ' premium', value: formatMoney(point[item.key]) + ' TRY', color: item.color,
  }));
  metrics.push({label:'Commission', value:formatMoney(point.commission) + ' TRY'},
    {label:'Policies', value:formatNumber(point.count)});
  const values = metrics.map(item => `<div style="--metric-color:${item.color || '#8796a5'}">
    <span>${item.label}</span><strong>${item.value}</strong></div>`).join('');
  const actions = chartViewport.monthly
    ? '<button class="btn" id="openMonthDays">View daily totals</button>'
    : `<button class="btn" data-date="${point.date}">Analyze day</button>
       <button class="btn" data-policy-date="${point.date}">View policies</button>`;
  const detail = byId('chartPointDetail');
  detail.hidden = false;
  detail.innerHTML = `<div class="timeline-detail-head"><h3>${escapeHtml(point.label)}</h3>
    <div>${actions}</div></div><div class="point-values">${values}</div>`;
  if (chartViewport.monthly) byId('openMonthDays').onclick = () => showDailyChart(point.date);
}

function showDailyChart(month) {
  const end = month ? dailyPoints.findLastIndex(p => p.date.startsWith(month)) : dailyPoints.length - 1;
  if (end < 0) return;
  chartViewport.monthly = false;
  chartViewport.count = Math.min(14, end + 1);
  if (month) chartViewport.count = dailyPoints.filter(p => p.date.startsWith(month)).length;
  chartViewport.start = end + 1 - chartViewport.count;
  selectedChartPoint = end;
  renderExecutiveChart();
}

byId('summaryMetric').addEventListener('change', renderExecutiveTable);
renderExecutiveTable();
renderExecutiveChart();

renderExecutiveChart(true);

function managementChanges(current, previous, key) {
  const groups = new Map();
  for (const [rows, sign] of [[current, 1], [previous, -1]]) {
    for (const row of rows) {
      const id = key === 'product' ? JSON.stringify([row.company, row.id ?? row.product]) : (row[key] || 'Unmapped region');
      if (!groups.has(id)) groups.set(id, {name: row[key] || 'Unmapped region', company: row.company, value: 0});
      groups.get(id).value += sign * row.commission;
    }
  }
  return [...groups.values()].sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

function managementTrendPoints(rows, activeMonth, cutoff) {
  const days = new Map();
  for (const row of rows) {
    if (row.date > cutoff) continue;
    const day = reportDay(row.date);
    days.set(day, (days.get(day) || 0) + row.commission);
  }
  const points = new Map();
  for (const [date, value] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    const closed = date.slice(0, 7) < activeMonth, key = closed ? date.slice(0, 7) : date;
    if (!points.has(key)) points.set(key, {key, closed, total: 0, days: 0});
    const point = points.get(key); point.total += value; point.days++;
  }
  return [...points.values()].map(p => ({...p, value: p.total / p.days,
    label: p.closed ? new Date(p.key + '-01T12:00:00').toLocaleDateString('en-US', {month: 'short', year: 'numeric'}) + ' ort.' : formatShortDate(p.key) + ' ' + new Date(p.key + 'T12:00:00Z').toLocaleDateString('en-US', {weekday: 'long', timeZone: 'UTC'})}));
}

function managementDelta(current, previous, metric, canCompare) {
  if (!canCompare) return '<span class="management-delta">No comparison data</span>';
  const diff = current - previous, sign = diff > 0 ? '+' : diff < 0 ? '−' : '';
  const change = previous > 0 ? `${sign}${formatNumber(Math.abs(diff / previous * 100), 1)}%` : 'No positive baseline';
  return `<span class="management-delta ${diff > 0 ? 'positive' : diff < 0 ? 'negative' : ''}">${diff > 0 ? '↑' : diff < 0 ? '↓' : '='} ${change} · ${sign}${formatMetric(Math.abs(diff), metric)}</span>`;
}

function managementChartFrame(title, width, height) {
  return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeHtml(title)}"><title>${escapeHtml(title)}</title>`;
}

function renderManagementTrend(points) {
  if (!points.length) return '<p class="management-empty">No commission data.</p>';
  const width = Math.max(1000, points.length * 45), height = 320, left = 96, right = width - 28, bottom = 214;
  const low = Math.min(0, ...points.map(p => p.value)), high = Math.max(0, ...points.map(p => p.value));
  const span = high - low || 1, y = v => bottom - (v - low) / span * 170;
  const x = i => points.length === 1 ? (left + right) / 2 : left + i * (right - left) / (points.length - 1);
  let svg = managementChartFrame('Commission trend. Squares show monthly averages and circles show daily totals.', width, height).replace('<svg ', `<svg style="min-width:${Math.max(880, points.length * 35)}px" `);
  for (let i = 0; i <= 4; i++) {
    const v = low + span * i / 4;
    svg += `<line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}" stroke="#eee6de"/><text x="${left - 10}" y="${y(v) + 4}" text-anchor="end" fill="#66594c" font-size="11">${formatNumber(v / 100, 0)}</text>`;
  }
  svg += `<polyline points="${points.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')}" fill="none" stroke="#b97838" stroke-width="2.5"/>`;
  points.forEach((p, i) => {
    const title = `${p.label}: ${formatMoney(p.value)} TRY${p.closed ? ' · ' + p.days + ' report days averaged' : ' · daily total'}`;
    svg += `<g><title>${escapeHtml(title)}</title>${p.closed ? `<rect x="${x(i)-4}" y="${y(p.value)-4}" width="8" height="8" fill="#80674e"/>` : `<circle cx="${x(i)}" cy="${y(p.value)}" r="4" fill="#b97838"/>`}</g>`;
    svg += `<text transform="translate(${x(i)},${bottom + 20}) rotate(-30)" text-anchor="end" font-size="11" fill="#66594c">${escapeHtml(p.label)}</text>`;
  });
  return svg + '</svg>';
}

function managementBridgeSteps(current, previous, changes) {
  const contributions = changes.filter(r => r.value !== 0);
  const main = contributions.slice(0, 5), rest = contributions.slice(5);
  if (rest.length) main.push({name: 'Other products', value: rest.reduce((s, r) => s + r.value, 0)});
  let running = previous;
  return [{name: 'Previous period', start: 0, end: previous, value: previous, total: true},
    ...main.map(r => {const start = running; running += r.value; return {...r, start, end: running};}),
    {name: 'Current period', start: 0, end: current, value: current, total: true}];
}

function renderManagementBridge(steps) {
  const width = 1000, height = 360, left = 90, bottom = 235;
  const low = Math.min(0, ...steps.flatMap(s => [s.start, s.end])), high = Math.max(0, ...steps.flatMap(s => [s.start, s.end]));
  const span = high - low || 1, y = v => bottom - (v - low) / span * 170, slot = (width - left - 20) / steps.length;
  let svg = managementChartFrame('Commission change by product from the previous period to the current period in TRY.', width, height);
  for (let i = 0; i <= 3; i++) {
    const v = low + span * i / 3;
    svg += `<line x1="${left}" x2="980" y1="${y(v)}" y2="${y(v)}" stroke="#eee6de"/><text x="${left-10}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="#66594c">${formatNumber(v / 100)}</text>`;
  }
  steps.forEach((s, i) => {
    const x = left + i * slot + slot * .18, barWidth = slot * .64, top = Math.min(y(s.start), y(s.end));
    const value = (s.total ? '' : s.value >= 0 ? '+' : '−') + formatNumber(Math.abs(s.value) / 100);
    const totalValue = s.total ? formatNumber(s.value / 100) : value;
    svg += `<g><title>${escapeHtml(s.name + (s.total || !s.company ? '' : ' · ' + s.company))}: ${totalValue} TRY</title><rect x="${x}" y="${top}" width="${barWidth}" height="${Math.max(1, Math.abs(y(s.start)-y(s.end)))}" fill="${s.total ? '#edcda4' : s.value >= 0 ? '#c4ddcb' : '#edceca'}"/><text x="${x+barWidth/2}" y="${top-10}" text-anchor="middle" font-size="11" fill="#382e23">${totalValue}</text></g>`;
    if (i < steps.length - 1) svg += `<line x1="${x+barWidth}" x2="${x+slot}" y1="${y(s.end)}" y2="${y(s.end)}" stroke="#b7a795" stroke-dasharray="3 3"/>`;
    const words = s.name.split(/\s+/), lines = [''];
    for (const word of words) {if ((lines.at(-1) + word).length > 17 && lines.at(-1)) lines.push(''); lines[lines.length-1] += (lines.at(-1) ? ' ' : '') + word;}
    svg += `<text x="${x+barWidth/2}" y="${bottom+24}" text-anchor="middle" font-size="11" fill="#66594c">${lines.slice(0, 4).map((line, j) => `<tspan x="${x+barWidth/2}" dy="${j ? 15 : 0}">${escapeHtml(line)}${j === 3 && lines.length > 4 ? '…' : ''}</tspan>`).join('')}</text>`;
  });
  return svg + '</svg>';
}

function managementBusinessModel(rows, period) {
  const selected = rows.filter(row => row.date >= period.start && row.date <= period.end);
  const groups = [ ['new', 'New business'], ['renewal', 'Renewal'], ['unknown', 'Unknown'] ].map(([key, label]) => {
    const items = selected.filter(row => policyBusinessType(row) === key);
    return {key, label, rows: items.length, ...sumRows(items)};
  });
  const total = sumRows(selected);
  const shareable = metric => total[metric] > 0 && groups.every(g => g[metric] >= 0);
  return {groups, total, rows: selected.length, shareable};
}

function renderManagementBusiness(period, current) {
  const model = managementBusinessModel(reportData.policies || [], period);
  if (!model.rows) {
    byId('managementBusiness').innerHTML = '<p class="management-empty">Business breakdown unavailable.</p>';
    return;
  }
  const groups = model.groups.filter(g => g.key !== 'unknown' || g.rows);
  const share = (g, metric) => model.shareable(metric) ? formatPercent(g[metric] / model.total[metric] * 100) : 'Share unavailable';
  const charts = [['count', 'Net policy breakdown'], ['commission', 'Commission breakdown']].map(([metric, label]) => {
    const description = groups.map(g => `${g.label}: ${share(g, metric)}`).join(' · ');
    const isMoney = metric === 'commission';
    const total = isMoney ? model.total[metric] / 100 : model.total[metric];
    const scaled = Math.abs(total) >= 1e6;
    const centerValue = formatNumber(scaled ? total / 1e6 : total, isMoney || scaled ? 2 : 0);
    const centerUnit = (scaled ? 'million ' : '') + (isMoney ? 'TRY' : 'policies');
    const exactTotal = formatMetric(model.total[metric], metric);
    let offset = 0;
    const colors = {new: '#163c61', renewal: '#007f79', unknown: '#bcb7af'};
    const circles = model.shareable(metric) ? groups.map(g => {
      const part = g[metric] / model.total[metric] * 100;
      const circle = `<circle cx="100" cy="100" r="78" fill="none" stroke="${colors[g.key]}" stroke-width="20" pathLength="100" stroke-dasharray="${part} ${100-part}" stroke-dashoffset="${-offset}" transform="rotate(-90 100 100)"><title>${escapeHtml(g.label + ': ' + share(g, metric))}</title></circle>`;
      offset += part;
      return circle;
    }).join('') : '';
    return `<section class="business-donut"><h3>${label}</h3><div class="business-donut-content">${model.shareable(metric)
      ? `<svg viewBox="0 0 200 200" role="img" aria-label="${escapeHtml(label + ', total ' + exactTotal + '. ' + description)}"><title>${escapeHtml('Total ' + exactTotal + ' · ' + description)}</title>${circles}<text x="100" y="98" text-anchor="middle" class="donut-center" style="font-size:${centerValue.length > 9 ? 23 : 30}px">${centerValue}</text><text x="100" y="120" text-anchor="middle" class="donut-caption">${centerUnit}</text></svg>`
      : `<div class="business-no-share"><strong>${exactTotal}</strong><p>Share unavailable for nonpositive totals.</p></div>`}
      <ul class="business-donut-legend">${groups.map(g => `<li class="business-legend-row"><div class="business-legend-label"><span><i style="background:${colors[g.key]}" aria-hidden="true"></i>${g.label}</span><span class="business-legend-share">${share(g, metric)}</span></div><strong class="business-legend-value">${isMoney ? formatMoney(g[metric]) + '<small> TRY</small>' : formatNumber(g[metric]) + '<small> policies</small>'}</strong></li>`).join('')}</ul></div></section>`;
  }).join('');
  const mismatch = ['count', 'premium', 'commission'].some(k => model.total[k] !== current[k]);
  byId('managementBusiness').innerHTML = `<div class="business-donuts">${charts}</div>
    ${mismatch ? '<p class="management-note business-coverage">This section covers available policies only.</p>' : ''}
    <div class="business-footnote"><span>${escapeHtml(formatDate(period.start) + ' – ' + formatDate(period.end))}</span><details><summary>Calculation details</summary><p>New business has renewal sequence zero. Shares use the period’s policy totals.${model.groups[2].rows ? ' Unknown renewals are included in totals.' : ''}</p></details></div>`;
}

function managementCalendarDays(start, end) {
  const days = (Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86400000 + 1;
  return Number.isInteger(days) && days > 0 ? days : 0;
}

function managementAverage(sources, comparison, period) {
  const currentDays = managementCalendarDays(period.start, period.end);
  const currentTotal = sumRows(sources.current);
  const start = comparison?.cumulativeStart, end = comparison?.cumulativeEnd;
  const count = start && end ? managementCalendarDays(start, end) : 0;
  const total = sumRows(sources.cumulative);
  const average = {}, actual = {};
  for (const key of ['premium','commission','count']) {
    average[key] = count ? total[key] / count : null;
    actual[key] = currentDays ? currentTotal[key] / currentDays : null;
  }
  return {average, actual, count, currentDays, start, end};
}

function managementAverageCard(model, key) {
  const average = model.average[key], actual = model.actual[key];
  const label = 'Year-to-date daily average';
  const value = v => key === 'count' ? formatNumber(v, 1) + ' policies' : formatMoney(v) + ' TRY';
  if (average === null || actual === null) return `<div class="management-average"><span>${label}</span><p>No comparison data.</p></div>`;
  const diff = actual-average, percent = average > 0 ? Math.abs(diff/average*100) : null;
  const status = diff === 0 ? 'At average' : `Average ${percent === null ? value(Math.abs(diff)) : formatPercent(percent)} ${diff > 0 ? 'above' : 'below'}`;
  const direction = diff > 0 ? 'positive' : diff < 0 ? 'negative' : 'neutral';
  const sign = diff > 0 ? '+' : diff < 0 ? '−' : '';
  const number = v => formatCompact(v, key !== 'count');
  const arrow = diff > 0 ? 'M6 18 18 6M6 6h12v12' : diff < 0 ? 'M6 6l12 12M6 18h12V6' : 'M5 9h14M5 15h14';
  return `<div class="management-average">
    <div class="average-comparison">
      <div class="average-period"><span>${model.currentDays > 1 ? 'Reporting period · daily average' : 'Report day'}</span><strong title="${value(actual)}">${number(actual)}</strong><small class="average-exact">${value(actual)} / day</small><p>${model.currentDays} calendar days${model.currentDays > 1 ? ' · period total ÷ ' + model.currentDays : ''}</p></div>
      <div class="average-reference"><span>${label}</span><strong title="${value(average)}">${number(average)}</strong><small class="average-exact">${value(average)} / day</small><p>${model.count} calendar days · since January 1</p></div>
    </div>
    <div class="average-verdict ${direction}" aria-label="${escapeHtml(status)}">
      <span class="average-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${arrow}"/></svg></span>
      <div><strong>${percent === null ? (diff === 0 ? 'Unchanged' : sign + value(Math.abs(diff))) : sign + formatPercent(percent)}</strong><span>${diff === 0 ? 'At average' : 'Average ' + (diff > 0 ? 'above' : 'below')}</span></div>
      <p>Daily fark <b>${sign}${value(Math.abs(diff))}</b></p>
    </div>
  </div>`;
}

function renderManagementDashboard() {
  const sources = overviewSources(), current = sumRows(sources.current), previous = sumRows(sources.previous), cumulative = sumRows(sources.cumulative);
  const comparison = reportData.meta.comparison, period = reportData.meta.period;
  const averageModel = managementAverage(sources, comparison, period);
  byId('managementAverageNote').textContent = averageModel.count
    ? `Daily average: ${formatDate(averageModel.start)} – ${formatDate(averageModel.end)} cumulative total / ${averageModel.count} calendar days. Includes weekends, holidays and days without sales. ${averageModel.currentDays > 1 ? 'Selected period total ' + averageModel.currentDays + ' days for comparison.' : 'Daily total compared with the average.'}`
    : 'Year-to-date average unavailable.';
  renderManagementBusiness(period, current);
  const range = p => p.start === p.end ? formatDate(p.end) : `${formatDate(p.start)} – ${formatDate(p.end)}`;
  const previousLabel = comparison ? range(comparison.previous) : sources.previousDate ? formatDate(sources.previousDate) : 'no data';
  const labels = {commission: 'Bank commission', premium: 'Net premiums', count: 'Net policy count'};
  const cumulativeRange = comparison ? `${formatDate(comparison.cumulativeStart)} – ${formatDate(comparison.cumulativeEnd)}` : 'Cumulative summary';
  byId('managementScope').textContent = `All insurers · Year to date: ${cumulativeRange}. Period compared with the daily average: ${range(period)}. Filters apply to detailed analysis.`;
  byId('managementDailyScope').textContent = `All insurers · ${range(period)} | Previous period: ${previousLabel}. ${period.days > 1 ? 'The current total includes the weekend. ' : ''}Filters below apply to detailed analysis.`;
  byId('managementKpis').innerHTML = Object.entries(labels).map(([key, label]) => `
    <article class="management-kpi management-kpi-${key}">
      <div class="management-card-main">
        <h2>Year to date ${label.toLocaleLowerCase('en')}</h2>
        <p class="management-card-period">${escapeHtml(cumulativeRange)}</p>
        <div class="management-value" title="${formatMetric(cumulative[key], key)}">${formatCompact(cumulative[key], key !== 'count')}</div>
        <p class="management-exact">${formatMetric(cumulative[key], key)}</p>
      </div>
      <div class="management-cumulative">${managementAverageCard(averageModel, key)}</div>
    </article>`).join('');
  byId('managementDailyKpis').innerHTML = Object.entries(labels).map(([key, label]) => `
    <article class="management-kpi management-kpi-${key}">
      <div class="management-card-main">
        <h2>${label}</h2>
        <p class="management-card-period">${escapeHtml(range(period))}</p>
        <div class="management-value" title="${formatMetric(current[key], key)}">${formatCompact(current[key], key !== 'count')}</div>
        <p class="management-exact">${formatMetric(current[key], key)}</p>
        ${managementDelta(current[key], previous[key], key, sources.canCompare)}
        <p class="management-previous">Previous period <strong>${sources.canCompare ? formatMetric(previous[key], key) : '—'}</strong></p>
      </div>
    </article>`).join('');
  const changes = managementChanges(sources.current, sources.previous, 'product');
  byId('managementTrend').innerHTML = renderManagementTrend(managementTrendPoints(allDaily, reportData.meta.created.slice(0, 7), period.end));
  byId('managementBridge').innerHTML = sources.canCompare ? renderManagementBridge(managementBridgeSteps(current.commission, previous.commission, changes)) : '<p class="management-empty">No previous period for comparison.</p>';
  const insights = [];
  if (sources.canCompare) {
    const best = changes.filter(r => r.value > 0).sort((a,b) => b.value-a.value)[0];
    insights.push(best ? ['Largest gain', `${best.name} (${best.company}), +${formatMoney(best.value)} TRY in commission growth.`] : ['Product contribution', 'No product gains.']);
    const worst = managementChanges(sources.current, sources.previous, 'region').filter(r => r.value < 0).sort((a,b) => a.value-b.value)[0];
    insights.push(worst ? ['Largest regional decline', `${worst.name}: ${formatMoney(worst.value)} TRY change in commission.`] : ['Regional change', 'No regional declines.']);
  } else insights.push(['Comparison', 'Previous period unavailable.']);
  const products = managementChanges(sources.current, [], 'product').sort((a,b) => b.value-a.value);
  if (current.commission > 0 && products.every(p => p.value >= 0)) {
    const n = Math.min(3, products.length), share = products.slice(0,n).reduce((s,p) => s+p.value,0) / current.commission * 100;
    insights.push(['Revenue by product', `Top ${n} products account for ${formatNumber(share, 1)}% of commission.`]);
  } else insights.push(['Commission breakdown', 'Product share unavailable for nonpositive totals.']);
  byId('managementInsights').innerHTML = insights.map(([title, text]) => `<li><strong>${escapeHtml(title)}</strong><span>${escapeHtml(text)}</span></li>`).join('');
}

renderManagementDashboard();

const totalDashboardData = reportData.totalDashboard;
const tdPalette = ['#163c61', '#007f79', '#c16b15', '#7756b3', '#93aabd'];
const tdBusinessNames = {new:'New business', renewal:'Renewal', unknown:'Unknown'};
const tdEmpty = '<p class="td-no-data">No sales.</p>';

function tdMonths(data) {
  const result = [], year = data.start.slice(0,4);
  for (let i = Number(data.start.slice(5,7)); i <= Number(data.end.slice(5,7)); i++) result.push(year + '-' + String(i).padStart(2,'0'));
  return result;
}
function tdMonthLabel(month, short=false) {
  return new Date(month+'-01T12:00:00Z').toLocaleDateString('en-US', {month:short?'short':'long',timeZone:'UTC'});
}
function tdPeriod(data, month) {
  if (!month) return {start:data.start, end:data.end};
  const next = new Date(month+'-01T00:00:00Z');
  next.setUTCMonth(next.getUTCMonth()+1);next.setUTCDate(0);
  return {start:month+'-01',end:next.toISOString().slice(0,10)<data.end?next.toISOString().slice(0,10):data.end};
}
function tdRows(rows, company, month='') {
  return rows.filter(r=>(!company || r.company===company) && (!month || r.month===month));
}
function tdGroup(rows, field) {
  const map=new Map();
  for(const r of rows) {
    const key=r[field];
    if(!map.has(key))map.set(key,{name:r.name||key, premium:0,commission:0,count:0});
    const item=map.get(key);
    for(const metric of ['premium','commission','count'])item[metric]+=r[metric];
  }
  return [...map.values()].sort((a,b)=>b.commission-a.commission || a.name.localeCompare(b.name,'en'));
}
function tdShares(rows) {return rows.length>0 && rows.every(r=>r.commission>=0) && sumRows(rows).commission>0;}
function tdBars(rows, options={}) {
  if(!rows.length)return tdEmpty;
  const domain=rows.map(r=>r.commission), low=Math.min(0,...domain), high=Math.max(0,...domain), span=high-low||1;
  const zero=-low/span*100, total=sumRows(rows).commission, shares=tdShares(rows);
  const selected=options.limit?rows.slice(0,options.limit):rows;
  return `<ul class="td-bar-list">${selected.map(r=>{
    const left=(Math.min(0,r.commission)-low)/span*100, width=Math.abs(r.commission)/span*100;
    return `<li><div class="td-bar-label"><span>${escapeHtml(r.name)}</span><strong title="${formatMoney(r.commission)} TRY">${formatCompact(r.commission)}</strong></div><div class="td-bar-track" aria-hidden="true"><i class="${r.commission<0?'td-bar-negative':''}" style="left:${left}%;width:${width}%"></i>${low<0?`<b style="left:${zero}%"></b>`:''}</div>${options.shares||options.count?`<div class="td-bar-meta">${options.shares?(shares?formatPercent(r.commission/total*100):'Share unavailable'):''}${options.count?' · '+formatNumber(r.count)+' net policies':''}</div>`:''}</li>`;
  }).join('')}</ul>${options.limit && rows.length>options.limit?`<p class="td-note">${rows.length} groups · Top ${selected.length} · All groups ${formatMoney(total)} TRY.</p>`:''}`;
}
function tdDistribution(rows, showCounts=false) {
  if(!rows.length)return tdEmpty;
  if(!tdShares(rows))return tdBars(rows,{count:showCounts})+'<p class="td-note">Share unavailable.</p>';
  const total=sumRows(rows).commission;
  const color=name=>tdPalette[Math.max(0,(showCounts?['New business','Renewal','Unknown']:uniqueValues(totalDashboardData.monthly,'company')).indexOf(name))%tdPalette.length];
  let offset=0;
  const circles=rows.map((r,i)=>{
    const part=r.commission/total*100;
    const shape=`<circle cx="80" cy="80" r="64" fill="none" stroke="${color(r.name)}" stroke-width="19" pathLength="100" stroke-dasharray="${part} ${100-part}" stroke-dashoffset="${-offset}" transform="rotate(-90 80 80)"><title>${escapeHtml(r.name)}: %${formatNumber(part,1)} · ${formatMoney(r.commission)} TRY</title></circle>`;
    offset+=part;return shape;
  }).join('');
  const description=rows.map(r=>r.name+': '+formatPercent(r.commission/total*100)).join(' · ');
  return `<div class="td-distribution"><div class="td-ring"><svg viewBox="0 0 160 160" role="img" aria-label="${escapeHtml(description)}">${circles}</svg><div class="td-ring-core"><strong>${formatCompact(total)}</strong><span>Commission</span></div></div><ul class="td-legend">${rows.map(r=>`<li><div class="td-legend-label"><i style="background:${color(r.name)}" aria-hidden="true"></i>${escapeHtml(r.name)}</div><strong>%${formatNumber(r.commission/total*100,1)}</strong><small>${showCounts?formatNumber(r.count)+' net policies':formatMoney(r.commission)+' TRY'}</small></li>`).join('')}</ul></div>`;
}
function tdTrend(data, company, selection) {
  const points=tdMonths(data).map(month=>({month,...sumRows(tdRows(data.monthly,company,month))}));
  const w=640,h=210,l=57,r=620,b=164,low=Math.min(0,...points.map(p=>p.commission)),high=Math.max(0,...points.map(p=>p.commission));
  const span=(high-low)||1, y=v=>b-(v-low)/span*139, x=i=>points.length===1?(l+r)/2:l+(r-l)*i/(points.length-1);
  let svg=`<svg viewBox="0 0 ${w} ${h}" role="group" aria-label="Monthly commission. Select a point to choose a month.">`;
  for(let i=0;i<=3;i++){
    const v=low+span*i/3;
    svg+=`<line x1="${l}" x2="${r}" y1="${y(v)}" y2="${y(v)}" stroke="#dce5ed"/><text x="${l-9}" y="${y(v)+4}" text-anchor="end" fill="#536679" font-size="12">${formatNumber(v/1e5,1)}</text>`;
  }
  const curve = points.map((p,i) => x(i) + ',' + y(p.commission)).join(' ');
  svg += `<defs><linearGradient id="commissionFill" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0%" stop-color="#4b90ca" stop-opacity=".2"/>
    <stop offset="100%" stop-color="#4b90ca" stop-opacity=".015"/>
  </linearGradient></defs>
  <polygon points="${l},${y(0)} ${curve} ${r},${y(0)}" fill="url(#commissionFill)"/>
  <polyline points="${curve}" fill="none" stroke="#163c61" stroke-width="3" stroke-linejoin="round"/>`;
  points.forEach((p,i)=>{
    const selected=selection===p.month, range=tdPeriod(data,p.month);
    const label=tdMonthLabel(p.month)+': '+formatMoney(p.commission)+' TRY · '+formatDate(range.end)+' through';
    svg+=`<g class="td-month" tabindex="0" role="button" aria-pressed="${selected}" data-total-month="${p.month}" aria-label="${escapeHtml(label+'; select this month')}"><title>${escapeHtml(label)}</title><circle cx="${x(i)}" cy="${y(p.commission)}" r="11" fill="transparent"/><circle cx="${x(i)}" cy="${y(p.commission)}" r="${selected?6:4}" fill="${selected?'#163c61':'#fff'}" stroke="#163c61" stroke-width="2"/><text x="${x(i)}" y="190" text-anchor="middle" fill="${selected?'#26292d':'#64696f'}" font-size="12" font-weight="${selected?700:500}">${tdMonthLabel(p.month,true)}</text></g>`;
  });
  return svg+'</svg>';
}
function tdPace(data, company, month) {
  const chosen=month||data.end.slice(0,7), range=tdPeriod(data,chosen);
  const days=managementCalendarDays(range.start,range.end), yearDays=managementCalendarDays(data.start,data.end);
  const actual=sumRows(tdRows(data.monthly,company,chosen)).commission/days;
  const average=sumRows(tdRows(data.monthly,company)).commission/yearDays;
  const difference=actual-average, direction=difference>0?'positive':difference<0?'negative':'';
  const percent=average>0?difference/average*100:null;
  const label=difference===0?'At average':(percent===null?formatMoney(Math.abs(difference))+' TRY':formatPercent(Math.abs(percent)))+(difference>0?' above':' below');
  const arrow=difference>0?'M6 18 18 6M6 6h12v12':difference<0?'M6 6l12 12M6 18h12V6':'M5 9h14M5 15h14';
  return `<p class="td-pace-label">${tdMonthLabel(chosen)} · Daily commission</p><div class="td-pace-number" title="${formatMoney(actual)} TRY">${formatCompact(actual)}</div><p class="td-note">${days} calendar days · ${formatDate(range.end)} through</p><div class="td-pace-reference"><span>Year-to-date daily average</span><strong title="${formatMoney(average)} TRY">${formatCompact(average)}</strong><span class="td-pace-exact">${formatMoney(average)} TRY</span><span>${yearDays} calendar days · Selected insurers</span></div><div class="td-change ${direction}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="${arrow}"/></svg>${label}</div><p class="td-note">Includes weekends, holidays and the current month.</p>`;
}

function renderTotalDashboard() {
  const data=totalDashboardData;
  if(!data || data.version!==1 || !data.validated || !['monthly','products','regions','channels','business'].every(k=>Array.isArray(data[k]))) {
    byId('totalEmpty').hidden=false;byId('totalContent').hidden=true;
    byId('totalCompany').disabled=true;byId('totalPeriod').disabled=true;return;
  }
  byId('totalEmpty').hidden=true;byId('totalContent').hidden=false;
  const company=byId('totalCompany').value, month=byId('totalPeriod').value, range=tdPeriod(data,month);
  const total=sumRows(tdRows(data.monthly,company,month));
  const scope=`${company||'All insurers'} · ${formatDate(range.start)} – ${formatDate(range.end)}`;
  byId('totalScope').textContent=scope+' · Data through: '+formatDate(data.end);
  const rate=total.premium>0?total.commission/total.premium*100:null;
  byId('totalKpis').innerHTML=[['Bank commission',formatCompact(total.commission),formatMoney(total.commission)+' TRY'],['Net premiums',formatCompact(total.premium),formatMoney(total.premium)+' TRY'],['Net policy count',formatCompact(total.count,false),formatNumber(total.count)+' policies'],['Commission / net premium',rate===null?'—':formatPercent(rate),'Revenue to sales ratio']].map(([label,value,note])=>`<article class="td-kpi"><h2>${label}</h2><strong title="${escapeHtml(note)}">${value}</strong><p>${escapeHtml(note)}</p></article>`).join('');
  byId('totalTrend').innerHTML=tdTrend(data,company,month);
  const last=tdPeriod(data,data.end.slice(0,7)), incomplete=Number(data.end.slice(8))<new Date(Date.UTC(Number(data.end.slice(0,4)),Number(data.end.slice(5,7)),0)).getUTCDate();
  byId('totalTrendNote').textContent=(incomplete?tdMonthLabel(last.start.slice(0,7))+': '+formatDate(last.end)+' through. ':'')+'Select a point to filter by month. The chart shows the full year.';
  byId('totalPace').innerHTML=tdPace(data,company,month);
  const bankCompanies=tdGroup(tdRows(data.monthly,'',month),'company');
  if(company){
    const bank=sumRows(bankCompanies).commission;
    byId('totalCompanies').innerHTML=`<div class="td-single-company"><h3>${escapeHtml(company)}</h3><strong>${formatCompact(total.commission)}</strong><p>${tdShares(bankCompanies)?'Commission share · '+formatNumber(total.commission/bank*100,1)+'%':'Share unavailable for nonpositive totals.'}</p></div>`;
  } else byId('totalCompanies').innerHTML=tdDistribution(bankCompanies);
  byId('totalProducts').innerHTML=tdBars(tdGroup(tdRows(data.products,company,month),'id'),{limit:5});
  const business=tdGroup(tdRows(data.business,company,month),'name').map(r=>({...r,name:tdBusinessNames[r.name]||r.name}));
  byId('totalBusiness').innerHTML=tdDistribution(business,true);
  byId('totalChannels').innerHTML=tdBars(tdGroup(tdRows(data.channels,company,month),'name'),{shares:true});
  const regions=tdRows(data.regions,company,month), unmatched=sumRows(regions.filter(r=>r.kind==='unmapped')).commission, excluded=sumRows(regions.filter(r=>r.kind==='digital')).commission;
  byId('totalRegions').innerHTML=tdBars(tdGroup(regions.filter(r=>r.kind==='region'),'key'),{limit:5})+`<p class="td-note">Unmapped: ${formatMoney(unmatched)} TRY.<br>Digital and call center: ${formatMoney(excluded)} TRY; excluded from regional rankings.</p>`;
  byId('totalBasis').textContent = 'Synthetic data · ' + formatDate(data.start) + ' – ' + formatDate(data.end);
}

if(totalDashboardData?.version===1 && totalDashboardData.validated) {
  byId('totalCompany').innerHTML='<option value="">All insurers</option>'+uniqueValues(totalDashboardData.monthly,'company').map(name=>`<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  byId('totalPeriod').innerHTML='<option value="">Year to date</option>'+tdMonths(totalDashboardData).map(month=>`<option value="${month}">${tdMonthLabel(month)} ${month.slice(0,4)}</option>`).join('');
}
byId('totalCompany').addEventListener('change',renderTotalDashboard);
byId('totalPeriod').addEventListener('change',renderTotalDashboard);
byId('totalTrend').addEventListener('click',event=>{
  const point=event.target.closest('[data-total-month]');
  if(point){byId('totalPeriod').value=point.dataset.totalMonth;renderTotalDashboard();}
});
byId('totalTrend').addEventListener('keydown',event=>{
  if(event.key==='Enter'||event.key===' '){const point=event.target.closest('[data-total-month]');if(point){event.preventDefault();byId('totalPeriod').value=point.dataset.totalMonth;renderTotalDashboard();}}
});
renderTotalDashboard();


'use strict';

const reportPages = {
  executive: 'Executive summary',
  total: 'Total Dashboard',
  summary: 'Sharing summary',
  timeline: 'Timeline',
  analysis: 'Performance analysis',
  products: 'Products',
  branches: 'Regions and branches',
  policies: 'Policy details',
  'comparison': 'Daily comparison'
};
const reportMenu = byId('reportMenu');

const pageAliases = {
  executiveOverview: 'summary', executiveChartPanel: 'timeline', analysis: 'analysis',
  productPanel: 'analysis', detailPanel: 'products', overview: 'total', managementDashboard: 'executive', method: 'kontrol'
};
const analysisOnly = '.analysis-heading, .kpis, .insight, .grid';
const sharedFilters = '.filters, .active-filters, .context';

function showReportPage(event) {
  const hash = location.hash.slice(1);
  const route = pageAliases[hash] || (reportPages[hash] ? hash : 'total');
  const management = route === 'executive';
  const all = route === 'comparison';
  const analysis = route === 'analysis';
  const policies = route === 'policies';
  fullView = route === 'products' || route === 'branches';
  if (fullView) {
    dimension = route === 'branches' ? 'branch' : 'product';
    page = 1;
    render();
  }
  document.body.dataset.page = route;
  document.querySelectorAll('main > *').forEach(section => {
    if (section.matches('script')) return;
    let visible = all || section.matches('.topline, .footer');
    if (section.matches('.hero')) visible = management || all || route === 'summary';
    if (section.id === 'managementDashboard') visible = management;
    if (section.id === 'managementDaily') visible = all;
    if (section.id === 'totalDashboard') visible = route === 'total';
    if (section.id === 'executiveOverview') visible = route === 'summary' || route === 'timeline';
    if (section.matches(analysisOnly)) visible = all || analysis;
    if (section.matches(sharedFilters)) visible = all || analysis || fullView || policies;
    if (section.id === 'policyPanel') visible = policies;
    if (section.id === 'detailPanel') visible = analysis || fullView;
    if (section.id === 'detailNavigation') visible = fullView;
    section.hidden = !visible;
  });
  byId('executiveOverview').firstElementChild.hidden = route !== 'summary';
  byId('staticChartPanel').hidden = route !== 'summary';
  byId('executiveChartPanel').hidden = route !== 'timeline';
  byId('currentPage').textContent = reportPages[route];
  document.querySelector('.hero h1').textContent = management ? 'Executive summary' : all ? 'Daily comparison' : 'Daily insurance report';
  document.querySelector('.hero .subtitle').textContent = management
    ? 'Year-to-date sales, daily averages and breakdowns.'
    : all ? 'Results and changes since the previous period.' : 'Sales, commission and policies by insurer and branch.';
  document.title = 'Demo Insurance | ' + reportPages[route];
  reportMenu.querySelectorAll('[data-route]').forEach(link => {
    if (link.dataset.route === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const heading = route === 'total' ? byId('totalTitle') : policies ? byId('policyTitle') : fullView ? byId('detailTitle') : route === 'timeline' ? byId('executiveChartTitle') :
    analysis ? byId('analysis').querySelector('h2') : all || management ? document.querySelector('.hero h1') : byId('executiveTitle');
  heading.setAttribute('tabindex', '-1');
  if (event) heading.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: 'instant' });
}

window.addEventListener('hashchange', showReportPage);
document.addEventListener('click', event => {
  const link = event.target.closest('[data-route]');
  if (link && link.hash === location.hash) showReportPage();
  if (event.target.closest('[data-date]')) {
    if (location.hash === '#analysis') showReportPage();
    else location.hash = 'analysis';
  }
});
showReportPage();


'use strict';

function changeChartZoom(factor) {
  const total = dailyPoints.length;
  const previous = chartViewport.count;
  const next = Math.min(total, Math.max(Math.min(5, total), Math.round(previous * factor)));
  chartViewport.start += Math.round((previous - next) / 2);
  chartViewport.count = next;
  renderExecutiveChart();
}
function panChart(direction) {
  chartViewport.start += direction * Math.max(1, Math.round((chartViewport.count) / 4));
  renderExecutiveChart();
}
byId('chartZoomIn').onclick = () => changeChartZoom(0.65);
byId('chartZoomOut').onclick = () => changeChartZoom(1.5);
byId('chartLeft').onclick = () => panChart(-1);
byId('chartRight').onclick = () => panChart(1);
byId('chartReset').onclick = () => {
  chartViewport.start = 0;
  chartViewport.count = dailyPoints.length;
  renderExecutiveChart();
};

byId('chartMonthly').onclick = () => {
  if (chartViewport.monthly) return;
  const month = dailyPoints[selectedChartPoint].date.slice(0, 7);
  selectedChartPoint = monthlyPoints.findIndex(p => p.date === month);
  Object.assign(chartViewport, {monthly: true, start: 0, count: monthlyPoints.length});
  renderExecutiveChart();
};
byId('chartDaily').onclick = () => {
  if (chartViewport.monthly) showDailyChart();
};

function showChartPoint(index) {
  selectedChartPoint = index;
  renderExecutiveChart();
  interactiveChart.querySelector(`[data-chart-point="${index}"]`)?.focus({preventScroll:true});
}
const interactiveChart = byId('executiveTimeChart');

new ResizeObserver(([entry]) => {
  const width = Math.round(entry.contentRect.width);
  if (width && width !== chartWidth) {
    chartWidth = width;
    renderExecutiveChart();
  }
}).observe(interactiveChart);
let chartDrag = null;
let suppressPointClick = false;
interactiveChart.addEventListener('pointerdown', event => {
  if (chartViewport.monthly || chartViewport.count === dailyPoints.length || event.button !== 0) return;
  suppressPointClick = false;
  chartDrag = { x: event.clientX, start: chartViewport.start, width: interactiveChart.getBoundingClientRect().width };
});
interactiveChart.addEventListener('pointermove', event => {
  if (!chartDrag) return;
  const distance = event.clientX - chartDrag.x;
  if (Math.abs(distance) < 8 && !suppressPointClick) return;
  suppressPointClick = true;
  interactiveChart.setPointerCapture(event.pointerId);
  const count = chartViewport.count;
  const start = Math.max(0, Math.min(dailyPoints.length - count, chartDrag.start - Math.round(distance / chartDrag.width * count)));
  if (start !== chartViewport.start) {
    chartViewport.start = start;
    renderExecutiveChart();
  }
});
interactiveChart.addEventListener('pointerup', () => { chartDrag = null; });
interactiveChart.addEventListener('pointercancel', () => { chartDrag = null; });
interactiveChart.addEventListener('click', event => {
  if (suppressPointClick) { suppressPointClick = false; return; }
  const point = event.target.closest('[data-chart-point]');
  if (point) showChartPoint(Number(point.dataset.chartPoint));
});
interactiveChart.addEventListener('keydown', event => {
  const point = event.target.closest('[data-chart-point]');
  if (point && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    const index = Number(point.dataset.chartPoint) + (event.key === 'ArrowLeft' ? -1 : 1);
    const total = chartViewport.monthly ? monthlyPoints.length : dailyPoints.length;
    if (index < 0 || index >= total) return;
    if (index < chartViewport.start) chartViewport.start = index;
    if (index >= chartViewport.start + chartViewport.count) chartViewport.start++;
    showChartPoint(index);
  }
  if (point && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    showChartPoint(Number(point.dataset.chartPoint));
  }
});
document.addEventListener('click', event => {
  const target = event.target.closest('[data-policy-date]');
  if (!target) return;
  selectReportDate(target.dataset.policyDate);
  render();
  location.hash = 'policies';
});

let policyPage = 1;
function policyBusinessType(row) {
  const sequence = row.renewalSequence;
  return Number.isInteger(sequence) && sequence >= 0 ? (sequence === 0 ? 'new' : 'renewal') : 'unknown';
}
const policyBusinessLabels = { new: 'New business', renewal: 'Renewal', unknown: 'Unknown' };
function policyScopeRows() {
  const mode = byId('mode').value;
  return (reportData.policies || []).filter(row => mode === 'period'
    ? row.date >= reportData.meta.period.start && row.date <= reportData.meta.period.end
    : mode === 'daily' && selectedDates.has(reportDay(row.date)));
}
function filteredPolicies() {
  const query = byId('policySearch').value.trim().toLocaleLowerCase('en');
  return policyScopeRows().filter(row => matches(row) &&
    (byId('policyBusinessType').value === 'all' || policyBusinessType(row) === byId('policyBusinessType').value) &&
    [row.policy, row.company, row.product, row.branch, row.date].some(value => String(value).toLocaleLowerCase('en').includes(query)));
}
function renderPolicies() {
  const mode = byId('mode').value;
  const available = policyScopeRows();
  const rows = filteredPolicies();
  const pages = Math.max(1, Math.ceil(rows.length / 20));
  policyPage = Math.max(1, Math.min(policyPage, pages));
  const policyDates = new Set((reportData.policies || []).map(row => row.date));
  const missingDates = mode === 'daily' ? [...selectedDates].flatMap(groupDates).filter(date => !policyDates.has(date)).sort() : [];
  byId('policyScope').textContent = mode === 'cumulative' ? 'Policy details are available by day.' :
    mode === 'daily' && !selectedDates.size ? 'Select a day to view policies.' :
    !available.length ? 'Select a reporting day with policy data.' :
    'Selected transactions · TRY · Masked policy numbers' +
    (missingDates.length ? ' Days without details: ' + missingDates.map(formatDate).join(', ') + '. These days are excluded from the table and CSV.' : '');
  byId('policyBody').innerHTML = rows.slice((policyPage - 1) * 20, policyPage * 20).map(row =>
    '<tr>' + [formatDate(row.date), row.company, row.policy, row.product, row.branch,
      policyBusinessLabels[policyBusinessType(row)], row.renewalSequence ?? '—', row.active || '—', formatNumber(row.count), formatMoney(row.premium),
      formatMoney(row.gross), formatMoney(row.commission)].map(value => '<td>' + escapeHtml(value) + '</td>').join('') + '</tr>'
  ).join('') || '<tr><td colspan="12" class="empty">No matching policies.</td></tr>';
  byId('policyBusinessSummary').innerHTML = rows.length ? Object.entries(policyBusinessLabels).map(([kind, label]) => {
    const items = rows.filter(row => policyBusinessType(row) === kind);
    if (!items.length) return '';
    const sums = sumRows(items);
    return `<tr><td>${label}</td><td>${formatNumber(sums.count)}</td><td>${formatMoney(sums.premium)}</td><td>${formatMoney(sums.commission)}</td></tr>`;
  }).join('') : '<tr><td colspan="4">No matching policies.</td></tr>';
  const total = sumRows(rows);
  byId('policyCount').textContent = `${formatNumber(rows.length)} transactions · ${formatNumber(total.count)} policies · Premium ${formatMoney(total.premium)} TRY · Commission ${formatMoney(total.commission)} TRY`;
  byId('policyPage').textContent = `Sayfa ${policyPage} / ${pages}`;
  byId('policyPrev').disabled = policyPage === 1;
  byId('policyNext').disabled = policyPage === pages;
  byId('policyCsvBtn').disabled = !rows.length;
}
function policyCsv(rows) {
  const cell = (value, index) => '"' + String(index < 8 && typeof value === 'string' && /^\s*[=+\-@\t\r\n]/.test(value)
    ? "'" + value : value ?? '').replace(/"/g, '""') + '"';
  const money = cents => (cents / 100).toFixed(2).replace('.', ',');
  const lines = [['Transaction date', 'Insurer', 'Policy number', 'Product', 'Branch', 'Business type', 'Renewal sequence',
    'Status code', 'Count', 'Premium (TRY)', 'Gross premium (TRY)', 'Commission (TRY)'],
    ...rows.map(row => [row.date, row.company, String(row.policy ?? ''), row.product, row.branch,
      policyBusinessLabels[policyBusinessType(row)], row.renewalSequence, row.active ?? '', row.count, money(row.premium), money(row.gross), money(row.commission)])];
  return '\ufeff' + lines.map(row => row.map(cell).join(';')).join('\r\n');
}
byId('policyCsvBtn').onclick = () => {
  const rows = filteredPolicies();
  if (!rows.length) return;
  const blob = new Blob([policyCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const scope = byId('mode').value === 'period' ? reportData.meta.period.start + '_' + reportData.meta.period.end
    : selectedDate() || selectedDates.size + '_selected_days';
  link.download = 'Demo_Insurance_Policies_' + scope + '.csv';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
byId('policySearch').addEventListener('input', () => { policyPage = 1; renderPolicies(); });
byId('policyBusinessType').addEventListener('change', () => { policyPage = 1; renderPolicies(); });
byId('policyPrev').onclick = () => { policyPage--; renderPolicies(); };
byId('policyNext').onclick = () => { policyPage++; renderPolicies(); };
document.addEventListener('report:filtered', () => { policyPage = 1; renderPolicies(); });
renderPolicies();

function preparePrintSummary() {
  const selectedMetric = byId('summaryMetric').value;
  byId('summaryMetric').value = 'all';
  renderExecutiveTable();
  const table = byId('executiveTable').cloneNode(true);
  table.removeAttribute('id');
  table.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
  byId('summaryMetric').value = selectedMetric;
  renderExecutiveTable();
  const rowCount = table.querySelectorAll('en').length;
  byId('printSheet').style.setProperty('--print-row-height', Math.min(3.3, 112 / rowCount) + 'mm');
  byId('printSheet').innerHTML = `<header class="print-heading"><img src="${byId('teamLogo').src}" alt="Demo Insurance"><div><h1>Demo Insurance · Daily insurance report</h1><p>${escapeHtml(byId('executiveScope').textContent)}</p></div></header>
    ${table.outerHTML}<h2>Monthly premiums · TRY</h2>
    <div class="chart-legend">${byId('staticLegend').innerHTML}</div><div class="print-chart">${byId('staticTimeChart').innerHTML}</div>`;
}
window.addEventListener('beforeprint', preparePrintSummary);
byId('printBtn').onclick = () => { preparePrintSummary(); window.print(); };

function pngLines(context, text, width) {
  const lines = [];
  let line = '';
  for (const word of text.trim().split(/\s+/)) {
    const candidate = line ? line + ' ' + word : word;
    if (line && context.measureText(candidate).width > width) {
      lines.push(line);
      line = word;
    } else line = candidate;
    while (context.measureText(line).width > width && line.length > 1) {
      let length = line.length - 1;
      while (length > 1 && context.measureText(line.slice(0, length)).width > width) length--;
      lines.push(line.slice(0, length));
      line = line.slice(length);
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function summaryPngCanvas(table) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Image export unavailable in this browser.');
  const rows = [...table.rows];
  const columns = [...rows[0].cells].reduce((sum, cell) => sum + cell.colSpan, 0);
  const widths = Array(columns).fill(160);
  widths[0] = 310;
  const used = rows.map(() => []), cells = [];
  const heights = rows.map(() => 38);
  rows.forEach((row, r) => {
    let c = 0;
    for (const cell of row.cells) {
      while (used[r][c]) c++;
      const span = cell.colSpan, rowSpan = cell.rowSpan;
      const header = cell.tagName === 'TH';
      const bold = header || row.classList.contains('company-group') || row.parentElement.tagName === 'TFOOT';
      const font = `${bold ? 700 : 400} ${header ? 15 : 14}px Arial`;
      const compact = cell.querySelector('.summary-compact');
      const exact = cell.querySelector('.summary-exact');
      const change = cell.querySelector('.up, .down');
      const parts = compact && exact ? [
        {text:compact.textContent, font:'700 14px Arial', lineHeight:20},
        {text:exact.textContent, font:'400 11px Arial', lineHeight:16, color:'#66594c'}
      ] : [{text:cell.textContent,
        font:change ? `${getComputedStyle(change).fontWeight} 14px Arial` : font,
        color:change ? getComputedStyle(change).color : undefined, lineHeight:20}];
      context.font = font;
      if (span === 1) for (const part of parts) {
        context.font = part.font;
        widths[c] = Math.max(widths[c], Math.min(340, context.measureText(part.text.trim()).width + 28));
      }
      cells.push({cell, r, c, span, rowSpan, font, header, parts});
      for (let dr = 0; dr < rowSpan; dr++) for (let dc = 0; dc < span; dc++) used[r + dr][c + dc] = true;
      c += span;
    }
  });
  for (const item of cells) {
    context.font = item.font;
    item.width = widths.slice(item.c, item.c + item.span).reduce((a, b) => a + b, 0);
    item.lines = item.parts.flatMap(part => {
      context.font = part.font;
      return pngLines(context, part.text, item.width - 28).map(text => ({...part, text}));
    });
    item.textHeight = item.lines.reduce((sum, line) => sum + line.lineHeight, 0);
    const required = Math.ceil((item.textHeight + 20) / item.rowSpan);
    for (let i = 0; i < item.rowSpan; i++) heights[item.r + i] = Math.max(heights[item.r + i], required);
  }
  const width = widths.reduce((a, b) => a + b, 0) + 48;
  context.font = '14px Arial';
  const headerX = 108;
  const scopeLines = pngLines(context, byId('executiveScope').textContent, width - headerX - 24);
  const top = Math.max(108, 78 + scopeLines.length * 20);
  const height = top + heights.reduce((a, b) => a + b, 0) + 28;
  const scale = Math.min(3, Math.sqrt(32000000 / (width * height)), 16000 / Math.max(width, height));
  if (scale < 2) throw new Error('Use Print / Save PDF for large summaries.');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  context.scale(scale, scale);
  context.fillStyle = '#fff'; context.fillRect(0, 0, width, height);
  const logo = byId('teamLogo');
  if (!logo?.naturalWidth || !logo.naturalHeight) throw new Error('Logo failed to load.');
  const logoScale = Math.min(64 / logo.naturalWidth, 64 / logo.naturalHeight);
  context.drawImage(logo, 24 + (64 - logo.naturalWidth * logoScale) / 2,
    20 + (64 - logo.naturalHeight * logoScale) / 2,
    logo.naturalWidth * logoScale, logo.naturalHeight * logoScale);
  context.fillStyle = '#382e23'; context.font = 'bold 24px Arial';
  context.fillText('Demo Insurance · Daily insurance report', headerX, 42);
  context.font = '14px Arial';
  scopeLines.forEach((line, i) => context.fillText(line, headerX, 68 + i * 20));
  for (const item of cells) {
    const x = 24 + widths.slice(0, item.c).reduce((a, b) => a + b, 0);
    const y = top + heights.slice(0, item.r).reduce((a, b) => a + b, 0);
    const h = heights.slice(item.r, item.r + item.rowSpan).reduce((a, b) => a + b, 0);
    const style = getComputedStyle(item.cell);
    const transparent = color => color === 'rgba(0, 0, 0, 0)' || color === 'transparent';
    const background = transparent(style.backgroundColor) ? getComputedStyle(item.cell.parentElement).backgroundColor : style.backgroundColor;
    context.fillStyle = transparent(background) ? '#fff' : background;
    context.fillRect(x, y, item.width, h);
    context.strokeStyle = '#dbcdb8'; context.lineWidth = 1;
    context.strokeRect(x, y, item.width, h);
    context.fillStyle = style.color; context.font = item.font; context.textBaseline = 'middle';
    const align = item.c === 0 ? 'left' : item.header ? 'center' : 'right';
    context.textAlign = align;
    const tx = align === 'left' ? x + 14 : align === 'center' ? x + item.width / 2 : x + item.width - 14;
    let lineY = y + (h - item.textHeight) / 2;
    item.lines.forEach(line => {
      context.font = line.font; context.fillStyle = line.color || style.color;
      context.fillText(line.text, tx, lineY + line.lineHeight / 2);
      lineY += line.lineHeight;
    });
  }
  return canvas;
}

function canvasPngBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG export failed.')), 'image/png'));
}

async function fullSummaryCanvas() {
  const logo = byId('teamLogo');
  if (!logo) throw new Error('Logo missing.');
  await logo.decode();
  const selectedMetric = byId('summaryMetric').value;
  let table;
  try {
    byId('summaryMetric').value = 'all';
    renderExecutiveTable();
    table = summaryPngCanvas(byId('executiveTable'));
  } finally {
    byId('summaryMetric').value = selectedMetric;
    renderExecutiveTable();
  }

  renderExecutiveChart(true);
  const svg = byId('staticTimeChart').querySelector('svg').cloneNode(true);
  svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  const padding = 60, chartWidth = table.width - padding * 2;
  const box = svg.viewBox.baseVal;
  const chartHeight = chartWidth * box.height / box.width;
  svg.setAttribute('width', Math.ceil(chartWidth));
  svg.setAttribute('height', Math.ceil(chartHeight));
  const image = new Image();
  await new Promise((resolve, reject) => {
    image.onload = resolve;
    image.onerror = () => reject(new Error('Chart export failed.'));
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  });
  const height = table.height + chartHeight + 210;
  const fit = Math.min(1, Math.sqrt(32000000 / (table.width * height)), 16000 / height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(table.width * fit);
  canvas.height = Math.floor(height * fit);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Image export failed.');
  context.scale(fit, fit);
  context.fillStyle = '#fff'; context.fillRect(0, 0, table.width, height);
  context.drawImage(table, 0, 0);
  context.fillStyle = '#382e23'; context.font = 'bold 32px Arial';
  context.fillText('Monthly premiums · TRY', padding, table.height + 48);
  let x = padding;
  context.font = '26px Arial';
  for (const series of overviewChartSeries()) {
    context.strokeStyle = series.color; context.lineWidth = 5;
    context.setLineDash(series.dash ? series.dash.split(' ').map(Number) : []);
    context.beginPath(); context.moveTo(x, table.height + 94); context.lineTo(x + 65, table.height + 94); context.stroke();
    context.fillStyle = '#382e23'; context.fillText(series.label, x + 80, table.height + 103);
    x += 120 + context.measureText(series.label).width;
  }
  context.setLineDash([]);
  context.drawImage(image, padding, table.height + 140, chartWidth, chartHeight);
  return canvas;
}

byId('summaryPngBtn').onclick = async () => {
  const button = byId('summaryPngBtn'), status = byId('summaryPngStatus');
  button.disabled = true;
  status.textContent = 'Preparing image…';
  try {
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
    const canvas = await fullSummaryCanvas();
    const blob = await canvasPngBlob(canvas);
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url;
    link.download = `Demo_Insurance_Summary_${reportData.meta.period.end}_table_and_chart.png`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    status.textContent = `${canvas.width} × ${canvas.height} PNG downloaded.`;
  } catch (error) {
    status.textContent = 'Download failed: ' + error.message;
  } finally {
    button.disabled = false;
  }
};

byId('summaryCopyBtn').onclick = async () => {
  const button = byId('summaryCopyBtn'), status = byId('summaryPngStatus');
  button.disabled = true;
  status.textContent = 'Copying summary…';
  try {
    if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
      throw new Error('Image copying unavailable in this browser.');
    }

    await navigator.clipboard.write([new ClipboardItem({ 'image/png': fullSummaryCanvas().then(canvasPngBlob) })]);
    status.textContent = 'Summary copied. Press Ctrl+V to paste.';
  } catch (error) {
    status.textContent = 'Check clipboard permissions or download the PNG.';
  } finally {
    button.disabled = false;
  }
};

    