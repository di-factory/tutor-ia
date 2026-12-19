const loginPanel = document.querySelector('#login-panel');
const adminPanel = document.querySelector('#admin-panel');
const notice = document.querySelector('#notice');
const ownerEmail = document.querySelector('#owner-email');
const logoutButton = document.querySelector('#logout');

async function api(path, options = {}) {
  const response = await fetch(`/api/admin${path}`, {
    credentials: 'same-origin',
    headers: options.body ? { 'Content-Type': 'application/json' } : {},
    ...options,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'The request could not be completed.');
  return data;
}

function showNotice(message = '') {
  notice.textContent = message;
}

function formatDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(
    value,
  );
}

function cell(row, value, { small = false } = {}) {
  const td = document.createElement('td');
  if (small) {
    const main = document.createElement('span');
    main.textContent = value || '—';
    td.append(main);
  } else {
    td.textContent = value ?? '—';
  }
  row.append(td);
  return td;
}

function metricCard(label, value) {
  const card = document.createElement('div');
  card.className = 'metric-card';
  const title = document.createElement('div');
  title.className = 'metric-label';
  title.textContent = label;
  const count = document.createElement('div');
  count.className = 'metric-value';
  count.textContent = String(value ?? '—');
  card.append(title, count);
  return card;
}

function setRows(target, rows, emptyText, render) {
  target.replaceChildren();
  if (!rows.length) {
    const row = document.createElement('tr');
    const value = document.createElement('td');
    value.colSpan = target.parentElement.querySelectorAll('thead th').length;
    value.textContent = emptyText;
    row.append(value);
    target.append(row);
    return;
  }
  rows.forEach((item) => render(target, item));
}

async function loadAnalytics() {
  const range = document.querySelector('#range').value;
  let path;
  if (range === 'custom') {
    const from = document.querySelector('#range-from').value;
    const to = document.querySelector('#range-to').value;
    if (!from || !to) return;
    path = `/analytics?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  } else {
    path = `/analytics?days=${range}`;
  }
  const data = await api(path);
  const metricGrid = document.querySelector('#metrics');
  metricGrid.replaceChildren(
    metricCard('Registrations', data.metrics.registrations),
    metricCard('Successful answers', data.metrics.successfulAnswers),
    metricCard('Active students', data.metrics.activeStudents),
    metricCard('Quota used', data.metrics.quotaUsed),
    metricCard('Quota exhausted', data.metrics.quotaExhausted),
    metricCard('Provider failures', data.metrics.providerFailures),
    metricCard('Approvals completed', data.metrics.approvals),
  );
  const state = document.querySelector('#account-state');
  state.textContent = `Current accounts · ${data.accounts.approved} approved · ${data.accounts.pending} awaiting parent approval · ${data.accounts.suspended} suspended`;
  const incomplete = document.querySelector('#incomplete-note');
  incomplete.hidden = data.completeness.complete;
  incomplete.textContent = `Some or all of this date range predates analytics collection. Recorded metrics begin ${formatDate(data.completeness.metricsStartedAt)}; older activity is incomplete.`;

  setRows(
    document.querySelector('#daily-rows'),
    data.daily,
    'No recorded activity in this range.',
    (target, item) => {
      const row = document.createElement('tr');
      [
        item.day,
        item.registrations,
        item.approvals,
        item.successfulAnswers,
        item.quotaUsed,
        item.quotaExhausted,
        item.providerFailures,
      ].forEach((value) => cell(row, value));
      target.append(row);
    },
  );
  for (const [key, id] of [
    ['grade', 'grade-breakdown'],
    ['subject', 'subject-breakdown'],
    ['topic', 'topic-breakdown'],
  ]) {
    const list = document.querySelector(`#${id}`);
    list.replaceChildren();
    if (!data.breakdowns[key].length) {
      const item = document.createElement('li');
      item.textContent = 'No recorded data';
      list.append(item);
    } else {
      data.breakdowns[key].forEach((entry) => {
        const item = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = entry.value;
        const count = document.createElement('b');
        count.textContent = String(entry.count);
        item.append(name, count);
        list.append(item);
      });
    }
  }
}

async function loadStudents() {
  const query = document.querySelector('#student-search').value.trim();
  const data = await api(`/students?q=${encodeURIComponent(query)}&limit=50`);
  setRows(
    document.querySelector('#student-rows'),
    data.students,
    'No student accounts match this search.',
    (target, student) => {
      const row = document.createElement('tr');
      row.dataset.studentId = student.id;
      cell(row, student.email);
      cell(row, student.grade);
      cell(row, student.approved ? 'Approved' : 'Pending');
      cell(row, student.suspended ? 'Suspended' : 'Active');
      cell(row, formatDate(student.registeredAt));
      cell(row, formatDate(student.lastActiveAt));
      const quotaCell = cell(row, '');
      const quota = document.createElement('input');
      quota.type = 'number';
      quota.min = '1';
      quota.max = '1000';
      quota.value = String(student.dailyLimitOverride ?? student.effectiveDailyLimit);
      quota.setAttribute('aria-label', `Daily limit for ${student.email}`);
      quotaCell.append(quota);
      const actionCell = cell(row, '');
      const actions = document.createElement('div');
      actions.className = 'row-actions';
      const statusButton = document.createElement('button');
      statusButton.className = 'quiet-button';
      statusButton.dataset.action = student.suspended ? 'reactivate' : 'suspend';
      statusButton.textContent = student.suspended ? 'Reactivate' : 'Suspend';
      actions.append(statusButton);
      const saveQuota = document.createElement('button');
      saveQuota.className = 'quiet-button';
      saveQuota.dataset.action = 'quota';
      saveQuota.textContent = 'Save limit';
      actions.append(saveQuota);
      const resetQuota = document.createElement('button');
      resetQuota.className = 'quiet-button';
      resetQuota.dataset.action = 'quota-default';
      resetQuota.textContent = 'Use default';
      actions.append(resetQuota);
      if (!student.approved) {
        const resend = document.createElement('button');
        resend.className = 'quiet-button';
        resend.dataset.action = 'resend';
        resend.textContent = 'Resend approval';
        actions.append(resend);
      }
      actionCell.append(actions);
      target.append(row);
    },
  );
}

async function loadSettings() {
  const { dailyQuestionLimit, summaryTemplate } = await api('/settings');
  document.querySelector('#settings-form [name="limit"]').value = String(dailyQuestionLimit);
  const editor = document.querySelector('#summary-template');
  editor.value = summaryTemplate;
  globalThis.renderSafeMarkdown(
    document.querySelector('#summary-template-preview'),
    summaryTemplate,
  );
}

async function loadAudit() {
  const { events } = await api('/audit?limit=50');
  setRows(
    document.querySelector('#audit-rows'),
    events,
    'No Admin activity recorded yet.',
    (target, event) => {
      const row = document.createElement('tr');
      [
        formatDate(event.createdAt),
        event.adminId ? `Owner #${event.adminId}` : 'System',
        event.action,
        event.target || '—',
        event.outcome,
        event.summary,
      ].forEach((value) => cell(row, value));
      target.append(row);
    },
  );
}

async function loadApp() {
  try {
    const { admin } = await api('/session');
    ownerEmail.textContent = admin.email;
    loginPanel.hidden = true;
    adminPanel.hidden = false;
    logoutButton.hidden = false;
    await Promise.all([loadAnalytics(), loadStudents(), loadSettings(), loadAudit()]);
  } catch (error) {
    if (error.message !== 'Owner sign-in required.') showNotice(error.message);
  }
}

async function configureLoginForm() {
  try {
    const { secondFactorRequired } = await api('/login-mode');
    const codeInput = document.querySelector('#login-form [name="code"]');
    codeInput.closest('label').hidden = !secondFactorRequired;
    codeInput.required = secondFactorRequired;
    document.querySelector('#login-instructions').textContent = secondFactorRequired
      ? 'Use your owner email, password, and authenticator code.'
      : 'Use your owner email and password.';
  } catch {
    // Keep the secure default form if the server cannot report its sign-in mode.
  }
}

void configureLoginForm();

document.querySelector('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  showNotice('');
  const values = Object.fromEntries(new FormData(event.currentTarget));
  try {
    const { admin } = await api('/login', { method: 'POST', body: JSON.stringify(values) });
    ownerEmail.textContent = admin.email;
    await loadApp();
  } catch (error) {
    showNotice(error.message);
  }
});

logoutButton.addEventListener('click', async () => {
  try {
    await api('/logout', { method: 'POST', body: '{}' });
    globalThis.location.reload();
  } catch (error) {
    showNotice(error.message);
  }
});

document.querySelector('#range').addEventListener('change', async (event) => {
  document.querySelector('#custom-range').hidden = event.currentTarget.value !== 'custom';
  if (event.currentTarget.value !== 'custom') {
    try {
      await loadAnalytics();
    } catch (error) {
      showNotice(error.message);
    }
  }
});
document.querySelector('#apply-range').addEventListener('click', async () => {
  try {
    await loadAnalytics();
  } catch (error) {
    showNotice(error.message);
  }
});
document.querySelector('#search-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    await loadStudents();
  } catch (error) {
    showNotice(error.message);
  }
});
document.querySelector('#settings-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const limit = Number(new FormData(event.currentTarget).get('limit'));
  try {
    await api('/settings/daily-limit', { method: 'POST', body: JSON.stringify({ limit }) });
    showNotice('Default daily limit saved.');
    await Promise.all([loadStudents(), loadAudit()]);
  } catch (error) {
    showNotice(error.message);
  }
});
const summaryTemplateEditor = document.querySelector('#summary-template');
summaryTemplateEditor.addEventListener('input', () => {
  globalThis.renderSafeMarkdown(
    document.querySelector('#summary-template-preview'),
    summaryTemplateEditor.value,
  );
});
document.querySelector('#summary-template-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    const { markdown } = await api('/settings/summary-template', {
      method: 'POST',
      body: JSON.stringify({ markdown: summaryTemplateEditor.value }),
    });
    summaryTemplateEditor.value = markdown;
    showNotice('Summary format saved for future sessions.');
    await loadAudit();
  } catch (error) {
    showNotice(error.message);
  }
});
document.querySelector('#student-rows').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const row = button.closest('tr');
  const id = row.dataset.studentId;
  const action = button.dataset.action;
  try {
    if (action === 'quota') {
      const limit = Number(row.querySelector('input').value);
      await api(`/students/${id}/quota`, { method: 'POST', body: JSON.stringify({ limit }) });
    } else if (action === 'quota-default') {
      await api(`/students/${id}/quota`, { method: 'POST', body: JSON.stringify({ limit: null }) });
    } else if (action === 'resend') {
      await api(`/students/${id}/approval/resend`, { method: 'POST', body: '{}' });
    } else {
      await api(`/students/${id}/${action}`, { method: 'POST', body: '{}' });
    }
    showNotice('Student account updated.');
    await Promise.all([loadStudents(), loadAudit()]);
  } catch (error) {
    showNotice(error.message);
  }
});

loadApp();
