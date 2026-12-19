# AI tutor: initial product specification

Status: draft for discussion. This document records the product decisions made so far; it is not an implementation plan.

## Purpose and audience

Help primary, secondary, and high school students with everyday learning. The first release targets families in Mexico and uses English. It supports Grades 1–12 (1–6 primary, 7–9 secondary, and 10–12 high school) and provides general educational support rather than following a specific country's curriculum.

## Learning experience

- Students choose to understand a lesson, work through homework, prepare for a test, or plan their studies.
- The initial subjects are maths and English. Maths topics are arithmetic and fractions; English topics are reading and writing. Students can choose an “Other” topic.
- Students provide their grade. The tutor adapts to their grade, subject, topic, and question.
- Students can chat and upload photos of exercises. The tutor starts with questions and hints to guide learning.
- Students can revisit and continue earlier conversations. At the end of a session, they receive a recap and can choose to attempt a practice exercise.
- For study planning, students can provide a learning goal and target date; the tutor suggests topics and practice sessions.

## Accounts and parents

- Students sign up with their email address, grade, and a parent's email address. They can explore an introduction before approval, but may use the tutor only after a parent approves through an email link.
- A parent can manage multiple students from one dashboard, with a separate summary for each child.
- The dashboard shows subjects and topics practiced, study activity, and areas that may need more practice. It shows summaries rather than full conversations.

## Reminders, usage, and wellbeing

- Study reminders go to the approved parent email, and to the student after the student verifies their email. Students choose days and times in Mexico City time; parents can pause or resume reminders per child.
- Students can attach one photo to a tutoring question, save a read-only summary when they finish a session, and build and track a weekly study plan. Parents can view summaries and plans without seeing conversation text.
- The service starts free. The current provisional default is 10 tutoring questions per student per Mexico City calendar day; the app shows remaining allowance and the next reset. The limit is configurable for later business plans.
- When a student raises a concern outside the tutor's teaching role, such as a personal crisis, the tutor responds supportively and encourages them to contact a trusted adult when appropriate.

## Later possibilities

Paid offerings and a version for schools and teachers are possible future directions; their scope and pricing are not yet defined.

## AI access preference

Families use a parent-authorized AI connection. The current supported path is a parent-provided OpenAI API key, billed separately from ChatGPT, entered through a parent-only email link and encrypted at rest. Do not use a parent's ChatGPT plan to fulfill a child's requests unless OpenAI explicitly authorizes an applicable exception; current public terms prohibit using one user's plan for another user's requests. Do not ask students to provide API keys.

## Open decisions

- How will parent approval, account recovery, multiple children, and changes of parent email work in detail?
- How will progress summaries and suggested areas for practice be determined and communicated?
- How will reminders be scheduled, adjusted, and disabled for each recipient?
- What age-appropriate safety, privacy, data retention, and consent requirements apply in the countries where the app launches? Mexico privacy review and OpenAI's under-13 Zero Data Retention requirements remain unresolved before real student data or launch.
- What should happen if an uploaded image is unclear, or the tutor cannot confidently answer?
- What accessibility and device support will the first release require?

## Implemented first-release defaults

- Grades 1–12: 1–6 primary, 7–9 secondary, and 10–12 high school.
- Maths: arithmetic and fractions. English: reading and writing. Both subjects offer Other.
- Ten questions per student per Mexico City calendar day; resets at local midnight. Failed provider requests do not count. The limit is configurable.
