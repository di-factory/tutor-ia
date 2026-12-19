const loginPanel = document.querySelector('#parent-login-panel');
const parentContent = document.querySelector('#parent-content');
const message = document.querySelector('#parent-message');
const studentsContainer = document.querySelector('#parent-students');

async function requestJson(path, data) {
  const response = await fetch(path, {
    method: data === undefined ? 'GET' : 'POST',
    headers: data === undefined ? {} : { 'Content-Type': 'application/json' },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Something went wrong. Please try again.');
  return result;
}

function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = content;
  return node;
}

function addSection(card, title, content) {
  const section = element('section', 'parent-learning-section');
  section.append(element('h3', '', title));
  section.append(content);
  card.append(section);
}

function renderStudent(overview) {
  const card = element('article', 'parent-student-card');
  card.dataset.studentId = overview.student.id;
  card.append(element('h2', '', overview.student.email));
  card.append(element('p', 'parent-student-meta', `Grade ${overview.student.grade}`));

  const activity = element('ul');
  overview.activity.forEach((item) => {
    activity.append(element('li', '', `${item.subject}: ${item.topic}`));
  });
  if (!overview.activity.length) activity.append(element('li', '', 'No study activity yet.'));
  addSection(card, 'Topics studied', activity);

  const summaries = element('div');
  if (!overview.summaries.length) {
    summaries.append(
      element('p', '', 'Summaries will appear when a student finishes a study session.'),
    );
  } else {
    overview.summaries.forEach((summary) => {
      const item = element('article', 'parent-summary');
      item.append(element('h4', '', `${summary.subject}: ${summary.topic}`));
      const content = element('div', 'parent-summary-content');
      globalThis.renderSafeMarkdown(content, summary.content);
      item.append(content);
      summaries.append(item);
    });
  }
  addSection(card, 'Session summaries', summaries);

  const plan = element('div', 'parent-plan');
  if (overview.studyPlan) {
    plan.append(
      element('p', '', `${overview.studyPlan.goal} · Target ${overview.studyPlan.targetDate}`),
    );
    const sessions = element('ul');
    overview.studyPlan.sessions.forEach((session) => {
      sessions.append(
        element(
          'li',
          '',
          `Week ${session.weekNumber}: ${session.title} — ${session.topic} · ${session.completed ? 'Complete' : 'Not complete'}`,
        ),
      );
    });
    plan.append(sessions);
  } else {
    plan.append(element('p', '', 'No study plan yet.'));
  }
  addSection(card, 'Study plan', plan);
  const reminders = element('div', 'parent-reminder-control');
  const paused = Boolean(overview.reminderPreferences?.paused);
  reminders.append(
    element('p', '', paused ? 'Reminders are paused.' : 'Reminders are active when scheduled.'),
  );
  const toggle = element('button', 'quiet-button', paused ? 'Resume reminders' : 'Pause reminders');
  toggle.type = 'button';
  toggle.dataset.action = 'toggle-reminders';
  toggle.dataset.paused = String(paused);
  reminders.append(toggle);
  addSection(card, 'Study reminders', reminders);
  return card;
}

async function loadDashboard() {
  await requestJson('/api/auth/parent-login/session');
  const { students } = await requestJson('/api/parent/dashboard');
  studentsContainer.replaceChildren();
  if (!students.length) {
    studentsContainer.append(
      element('p', '', 'No approved student accounts are linked to this email.'),
    );
  } else {
    students.forEach((student) => studentsContainer.append(renderStudent(student)));
  }
  loginPanel.hidden = true;
  parentContent.hidden = false;
}

document.querySelector('#parent-login').addEventListener('submit', async (event) => {
  event.preventDefault();
  message.textContent = '';
  const email = new FormData(event.currentTarget).get('email');
  try {
    const result = await requestJson('/api/auth/parent-login/request', { email });
    message.textContent = result.message;
    event.currentTarget.reset();
  } catch (error) {
    message.textContent = error.message;
  }
});

document.querySelector('#parent-logout').addEventListener('click', async () => {
  try {
    await requestJson('/api/auth/parent-login/logout', {});
    parentContent.hidden = true;
    loginPanel.hidden = false;
    message.textContent = 'Signed out.';
  } catch (error) {
    message.textContent = error.message;
  }
});

studentsContainer.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action="toggle-reminders"]');
  if (!button) return;
  const card = button.closest('[data-student-id]');
  try {
    await requestJson(`/api/parent/students/${card.dataset.studentId}/reminders`, {
      paused: button.dataset.paused !== 'true',
    });
    await loadDashboard();
  } catch (error) {
    message.textContent = error.message;
  }
});

const token = new URLSearchParams(location.search).get('token');
if (token) {
  history.replaceState(null, '', '/parent-dashboard');
  requestJson('/api/auth/parent-login/confirm', { token })
    .then(loadDashboard)
    .catch((error) => {
      message.textContent = error.message;
    });
} else {
  loadDashboard().catch(() => {
    loginPanel.hidden = false;
    parentContent.hidden = true;
  });
}
