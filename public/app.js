const message = document.querySelector('#message');
const forms = document.querySelector('#account-forms');
const session = document.querySelector('#session');
const status = document.querySelector('#session-status');
const resend = document.querySelector('#resend');
const parentConnectRequest = document.querySelector('#parent-connect-request');
const tutoring = document.querySelector('#tutoring');
const conversationView = document.querySelector('#conversation');
let activeConversation = null;
let activeStudyPlan = null;

async function requestJson(prefix, path, data) {
  const response = await fetch(
    `${prefix}${path}`,
    data === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        },
  );
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'Something went wrong. Please try again.');
    error.status = response.status;
    throw error;
  }
  return result;
}
const api = (path, data) => requestJson('/api/auth', path, data);
const tutorApi = (path, data) => requestJson('/api/tutor', path, data);

async function patchTutor(path, data) {
  const response = await fetch(`/api/tutor${path}`, {
    method: 'PATCH',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'The request could not be completed.');
  return result;
}

function renderStudyPlan(plan) {
  activeStudyPlan = plan;
  const content = document.querySelector('#study-plan-content');
  const form = document.querySelector('#study-plan-form');
  const sessions = document.querySelector('#study-plan-sessions');
  sessions.replaceChildren();
  if (!plan) {
    content.hidden = true;
    form.hidden = false;
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    form.elements.targetDate.min = tomorrow;
    return;
  }
  form.hidden = true;
  content.hidden = false;
  form.elements.goal.value = plan.goal;
  form.elements.targetDate.value = plan.targetDate;
  plan.sessions.forEach((session) => {
    const row = document.createElement('div');
    row.className = 'study-plan-session';
    row.dataset.sessionId = session.id;
    const done = document.createElement('input');
    done.type = 'checkbox';
    done.checked = session.completed;
    done.setAttribute('aria-label', `Mark ${session.title} complete`);
    const title = document.createElement('input');
    title.value = session.title;
    title.maxLength = 120;
    title.setAttribute('aria-label', 'Study session title');
    const topicInput = document.createElement('input');
    topicInput.value = session.topic;
    topicInput.maxLength = 160;
    topicInput.setAttribute('aria-label', 'Study topic');
    const week = document.createElement('span');
    week.textContent = `Week ${session.weekNumber}`;
    done.addEventListener('change', async () => {
      try {
        const result = await tutorApi(`/plans/sessions/${session.id}/completion`, {
          completed: done.checked,
        });
        renderStudyPlan(result.plan);
      } catch (error) {
        done.checked = !done.checked;
        message.textContent = error.message;
      }
    });
    row.append(done, week, title, topicInput);
    sessions.append(row);
  });
}

async function loadStudyPlan() {
  const { plan } = await tutorApi('/plans');
  renderStudyPlan(plan);
}

async function loadReminderPreferences() {
  const { preferences } = await tutorApi('/reminders');
  const statusText = document.querySelector('#student-email-verification-status');
  statusText.textContent = preferences?.studentEmailVerified
    ? 'Your email is verified.'
    : 'Your parent will receive reminders until you verify your email.';
  if (preferences) {
    document.querySelectorAll('#reminder-form [name="day"]').forEach((input) => {
      input.checked = preferences.days.includes(Number(input.value));
    });
    document.querySelector('#reminder-form [name="localTime"]').value = preferences.localTime;
  }
  document.querySelector('#request-email-verification').hidden = Boolean(
    preferences?.studentEmailVerified,
  );
}

async function loadConversations() {
  const { conversations } = await tutorApi('/conversations');
  const list = document.querySelector('#conversations');
  list.replaceChildren();
  conversations.forEach((conversation) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${conversation.subject}: ${conversation.topic}`;
    button.addEventListener('click', () => {
      openConversation(conversation.id).catch((error) => {
        message.textContent = error.message;
      });
    });
    item.append(button);
    list.append(item);
  });
}

async function refreshUsage() {
  const usage = await tutorApi('/usage');
  document.querySelector('#usage').textContent =
    `${usage.remaining} of ${usage.limit} questions left. Resets ${new Date(usage.resetAt).toLocaleString()}.`;
}

async function openConversation(id) {
  const { conversation } = await tutorApi(`/conversations/${encodeURIComponent(id)}`);
  activeConversation = conversation.id;
  conversationView.hidden = false;
  document.querySelector('#conversation-title').textContent =
    `${conversation.subject}: ${conversation.topic}`;
  const messages = document.querySelector('#messages');
  messages.replaceChildren();
  conversation.messages.forEach((entry) => {
    const paragraph = document.createElement('p');
    paragraph.dataset.role = entry.role;
    paragraph.textContent = `${entry.role === 'student' ? 'You' : 'Tutor'}: ${entry.content}`;
    messages.append(paragraph);
  });
  const summarySection = document.querySelector('#session-summary');
  summarySection.hidden = true;
  document.querySelector('#question-form').hidden = false;
  document.querySelector('#finish-session').hidden = false;
  try {
    const { summary } = await tutorApi(`/conversations/${encodeURIComponent(id)}/summary`);
    showStudentSummary(summary.content);
  } catch (error) {
    if (error.status !== 404) throw error;
  }
}

function showStudentSummary(content) {
  globalThis.renderSafeMarkdown(document.querySelector('#session-summary-content'), content);
  document.querySelector('#session-summary').hidden = false;
  document.querySelector('#finish-session').hidden = true;
  document.querySelector('#question-form').hidden = true;
}

async function updateSession() {
  try {
    const { student } = await api('/session');
    forms.hidden = true;
    session.hidden = false;
    status.textContent = student.approved
      ? 'Your parent approved your account. The tutor is being prepared.'
      : 'Your account is waiting for parent approval.';
    resend.hidden = student.approved;
    parentConnectRequest.hidden = !student.approved;
    tutoring.hidden = true;
    if (student.approved) {
      try {
        await loadConversations();
        await refreshUsage();
        await loadStudyPlan();
        await loadReminderPreferences();
        status.textContent = 'Your parent approved your account.';
        tutoring.hidden = false;
      } catch (error) {
        status.textContent =
          error.status === 403
            ? 'Your parent approved your account. Ask them to set up AI access.'
            : 'Your parent approved your account. The tutor is being prepared.';
      }
    }
  } catch {
    forms.hidden = false;
    session.hidden = true;
    tutoring.hidden = true;
    conversationView.hidden = true;
    activeConversation = null;
  }
}

function handle(form, action) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.textContent = '';
    try {
      await action(Object.fromEntries(new FormData(form)));
    } catch (error) {
      message.textContent = error.message || 'Something went wrong. Please try again.';
    }
  });
}

handle(document.querySelector('#register'), async (data) => {
  const result = await api('/register', data);
  message.textContent = result.approvalEmailSent
    ? 'Account created. Ask your parent to check their email, then sign in.'
    : 'Account created, but the approval email could not be sent. Sign in to retry.';
  document.querySelector('#register').reset();
});
handle(document.querySelector('#login'), async (data) => {
  await api('/login', data);
  document.querySelector('#login').reset();
  await updateSession();
});
const recoveryForm = document.querySelector('#password-recovery');
document.querySelector('#forgot-password-toggle').addEventListener('click', () => {
  recoveryForm.hidden = !recoveryForm.hidden;
  const loginEmail = document.querySelector('#login input[name="email"]').value;
  if (loginEmail) recoveryForm.elements.email.value = loginEmail;
});
handle(recoveryForm, async ({ email }) => {
  const result = await api('/recovery/request', { email });
  message.textContent = result.message;
  recoveryForm.reset();
});
const resetPanel = document.querySelector('#password-reset-panel');
const topic = document.querySelector('#topic');
const subject = document.querySelector('#new-conversation select[name="subject"]');
subject.addEventListener('change', () => {
  const choices = subject.value === 'maths' ? ['Fractions', 'Arithmetic'] : ['Reading', 'Writing'];
  topic.replaceChildren();
  choices.forEach((name) => {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    topic.append(option);
  });
  const other = document.createElement('option');
  other.value = 'other';
  other.textContent = 'Other';
  topic.append(other);
  document.querySelector('#other-topic-label').hidden = true;
  document.querySelector('#other-topic').required = false;
});
topic.addEventListener('change', () => {
  const other = topic.value === 'other';
  document.querySelector('#other-topic-label').hidden = !other;
  document.querySelector('#other-topic').required = other;
});
handle(document.querySelector('#new-conversation'), async (data) => {
  const chosenTopic = data.topic === 'other' ? data.otherTopic : data.topic;
  const { conversation } = await tutorApi('/conversations', {
    subject: data.subject,
    topic: chosenTopic,
  });
  await loadConversations();
  await openConversation(conversation.id);
});
handle(document.querySelector('#study-plan-form'), async ({ goal, targetDate }) => {
  const { plan } = await tutorApi('/plans', { goal, targetDate, subject: 'general', topic: goal });
  renderStudyPlan(plan);
  message.textContent =
    'Your weekly study plan is ready. You can edit the sessions and check them off as you go.';
});
document.querySelector('#save-study-plan').addEventListener('click', async () => {
  if (!activeStudyPlan) return;
  const sessions = [...document.querySelectorAll('.study-plan-session')].map((row, index) => ({
    id: Number(row.dataset.sessionId),
    weekNumber: activeStudyPlan.sessions[index].weekNumber,
    title: row.querySelectorAll('input')[1].value,
    topic: row.querySelectorAll('input')[2].value,
    completed: row.querySelector('input[type="checkbox"]').checked,
  }));
  try {
    const { plan } = await patchTutor('/plans', {
      goal: document.querySelector('#study-plan-form').elements.goal.value,
      targetDate: document.querySelector('#study-plan-form').elements.targetDate.value,
      sessions,
    });
    renderStudyPlan(plan);
    message.textContent = 'Your study plan was saved.';
  } catch (error) {
    message.textContent = error.message;
  }
});
handle(document.querySelector('#reminder-form'), async ({ localTime }) => {
  const days = [...document.querySelectorAll('#reminder-form [name="day"]:checked')].map((input) =>
    Number(input.value),
  );
  const { preferences } = await tutorApi('/reminders', { days, localTime });
  await loadReminderPreferences();
  message.textContent = `Reminder schedule saved for ${preferences.localTime} Mexico City time.`;
});
document.querySelector('#request-email-verification').addEventListener('click', async () => {
  try {
    const result = await api('/email-verification/request', {});
    message.textContent = result.message;
  } catch (error) {
    message.textContent = error.message;
  }
});
const imageInput = document.querySelector('#question-image');
const imageName = document.querySelector('#image-name');
const removePhoto = document.querySelector('#remove-photo');
const acceptedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

function clearImageSelection() {
  imageInput.value = '';
  imageName.textContent = '';
  imageName.hidden = true;
  removePhoto.hidden = true;
}

function imageAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new globalThis.FileReader();
    reader.addEventListener('load', () => resolve(reader.result));
    reader.addEventListener('error', () => reject(new Error('The photo could not be read.')));
    reader.readAsDataURL(file);
  });
}

imageInput.addEventListener('change', () => {
  const file = imageInput.files[0];
  if (!file) return clearImageSelection();
  if (!acceptedImageTypes.has(file.type)) {
    clearImageSelection();
    message.textContent = 'Choose a JPEG, PNG, or WebP photo.';
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    clearImageSelection();
    message.textContent = 'Photos must be 5 MB or smaller.';
    return;
  }
  message.textContent = '';
  imageName.textContent = file.name;
  imageName.hidden = false;
  removePhoto.hidden = false;
});
removePhoto.addEventListener('click', clearImageSelection);

handle(document.querySelector('#question-form'), async ({ question }) => {
  if (!activeConversation) return;
  try {
    const file = imageInput.files[0];
    const image = file ? await imageAsDataUrl(file) : undefined;
    await tutorApi(`/conversations/${encodeURIComponent(activeConversation)}/messages`, {
      question,
      ...(image ? { image } : {}),
    });
    document.querySelector('#question-form').reset();
    clearImageSelection();
    await openConversation(activeConversation);
  } finally {
    await refreshUsage();
  }
});
document.querySelector('#finish-session').addEventListener('click', async () => {
  if (!activeConversation) return;
  const button = document.querySelector('#finish-session');
  button.disabled = true;
  message.textContent = '';
  try {
    const { summary } = await tutorApi(
      `/conversations/${encodeURIComponent(activeConversation)}/finish`,
      {},
    );
    showStudentSummary(summary.content);
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});
resend.addEventListener('click', async () => {
  try {
    await api('/approval/resend', {});
    message.textContent = 'Approval email sent.';
  } catch (error) {
    message.textContent = error.message;
  }
});
parentConnectRequest.addEventListener('click', async () => {
  try {
    await api('/parent-connection/request', {});
    message.textContent = 'A secure parent connection link was sent to the parent email.';
  } catch (error) {
    message.textContent = error.message;
  }
});
document.querySelector('#logout').addEventListener('click', async () => {
  try {
    await api('/logout', {});
    message.textContent = 'Signed out.';
    await updateSession();
  } catch (error) {
    message.textContent = error.message;
  }
});

fetch('/api/demo')
  .then((response) => (response.ok ? response.json() : null))
  .then((result) => {
    if (result?.demo) {
      document.querySelector('#demo-banner').hidden = false;
      parentConnectRequest.hidden = true;
    }
  })
  .catch(() => {});

if (location.pathname === '/parent-connect') {
  const token = new URLSearchParams(location.search).get('token');
  history.replaceState(null, '', '/parent-connect');
  forms.hidden = true;
  session.hidden = true;
  document.querySelector('#parent-connection').hidden = false;
  handle(document.querySelector('#parent-connect-form'), async ({ apiKey }) => {
    await api('/parent-connection/connect', { token, apiKey });
    document.querySelector('#parent-connect-form').reset();
    document.querySelector('#parent-connection').hidden = true;
    message.textContent = 'AI access connected. The student can now use the tutor.';
  });

  const emailVerificationToken = new URLSearchParams(location.search).get('token');
  if (location.pathname === '/verify-email' && emailVerificationToken) {
    history.replaceState(null, '', '/');
    api('/email-verification/confirm', { token: emailVerificationToken })
      .then(() => {
        message.textContent = 'Email verified. Sign in to see your reminder settings.';
        return updateSession();
      })
      .catch((error) => {
        message.textContent = error.message;
      });
  }
  document.querySelector('#parent-disconnect').addEventListener('click', async () => {
    try {
      await api('/parent-connection/disconnect', { token });
      document.querySelector('#parent-connection').hidden = true;
      message.textContent = 'AI access disconnected.';
    } catch (error) {
      message.textContent = error.message;
    }
  });
} else if (location.pathname === '/approve') {
  const token = new URLSearchParams(location.search).get('token');
  history.replaceState(null, '', '/approve');
  document.querySelector('#approval').hidden = false;
  forms.hidden = true;
  document.querySelector('#approve').addEventListener('click', async () => {
    try {
      await api('/approval/confirm', { token });
      message.textContent = 'Approval confirmed. The student can now sign in.';
      document.querySelector('#approval').hidden = true;
    } catch (error) {
      message.textContent = error.message;
    }
  });
} else if (location.pathname === '/reset-password') {
  const token = new URLSearchParams(location.search).get('token');
  history.replaceState(null, '', '/reset-password');
  forms.hidden = true;
  session.hidden = true;
  tutoring.hidden = true;
  resetPanel.hidden = !token;
  if (!token) {
    message.textContent = 'This reset link is missing. Request a new one from the sign-in page.';
  }
  handle(document.querySelector('#password-reset'), async ({ password }) => {
    await api('/recovery/complete', { token, password });
    document.querySelector('#password-reset').reset();
    resetPanel.hidden = true;
    forms.hidden = false;
    message.textContent = 'Password updated. Sign in with your new password.';
  });
} else {
  updateSession();
}
