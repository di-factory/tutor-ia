import { createAccounts } from './accounts.js';
import { createApp } from './app.js';
import { createConversations } from './conversations.js';
import { mexicoCityDailyWindow } from './daily-window.js';
import { createUsage } from './usage.js';

const accounts = createAccounts();
const conversations = createConversations();
const usage = createUsage({ limit: 10, windowFor: mexicoCityDailyWindow });

const student = accounts.register({
  email: 'alex.demo@example.test',
  parentEmail: 'parent.demo@example.test',
  grade: '6',
  password: 'demo-password-123',
});
let approvalToken;
await accounts.sendApproval(student.id, async ({ token }) => {
  approvalToken = token;
});
accounts.approve(approvalToken);

const mathConversation = conversations.create(student.id, 'maths', 'Fractions');
conversations.appendExchange(
  student.id,
  mathConversation.id,
  'How do I add 1/4 and 2/4?',
  'The bottom numbers match, so we can keep the same size pieces. What do you get when you add the top numbers?',
);
const englishConversation = conversations.create(student.id, 'english', 'Reading');
conversations.appendExchange(
  student.id,
  englishConversation.id,
  'How do I find the main idea?',
  'Look for what the author keeps returning to. Which detail appears more than once?',
);

const app = createApp({
  accounts,
  conversations,
  usage,
  demoMode: true,
  demoStudentId: student.id,
  parentConnection: {
    getForStudent: async (studentId) => (studentId === student.id ? { provider: 'demo' } : null),
  },
  answerQuestion: async ({ subject, topic }) => {
    if (subject === 'maths') {
      return `Let's take ${topic.toLowerCase()} one step at a time. What have you tried so far?`;
    }
    return `Let's explore ${topic.toLowerCase()} together. What is one detail you noticed first?`;
  },
  sendApprovalEmail: async () => {},
});

const port = Number(process.env.PORT || 3000);
const server = app.listen(port, '127.0.0.1', () => {
  console.log(`Tutor IA demo: http://127.0.0.1:${port}/demo`);
  console.log(
    'Synthetic data only. Tutor responses are simulated; no email or AI service is called.',
  );
});

function close() {
  server.close(() => {
    usage.close();
    conversations.close();
    accounts.close();
  });
}

process.on('SIGINT', close);
process.on('SIGTERM', close);
