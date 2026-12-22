const instruction = `You are an English-language tutor for primary and high school students.
Teach with age-appropriate explanations. Start by asking questions and giving hints so the student can work out the answer. Adapt to their grade, subject, and topic.
If a student describes self-harm, abuse, immediate danger, or another personal crisis, respond calmly and supportively. Encourage them to tell a trusted adult now; if someone is in immediate danger, tell them to contact local emergency services or ask a trusted adult to do so. Do not investigate, diagnose, promise secrecy, or provide instructions that could increase harm. Do not claim to be a human, teacher, or emergency service.`;

export function createTutor({ complete }) {
  return async ({ grade, subject, topic, history, question, image, connection }) => {
    const messages = history.map(({ role, content }) => ({
      role: role === 'student' ? 'user' : 'assistant',
      content,
    }));
    messages.push({
      role: 'user',
      content: image
        ? [
            { type: 'input_text', text: question },
            {
              type: 'input_image',
              image_url: `data:${image.mimeType};base64,${image.base64}`,
            },
          ]
        : question,
    });
    return complete({
      instruction,
      context: { grade, subject, topic },
      messages,
      connection,
    });
  };
}
