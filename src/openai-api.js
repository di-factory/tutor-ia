export function createOpenAICompletion({ model, request = fetch }) {
  if (typeof model !== 'string' || !model.trim()) throw new Error('OPENAI_MODEL is required.');
  return async ({ instruction, context, messages, connection }) => {
    if (connection?.provider !== 'openai-api' || typeof connection.apiKey !== 'string') {
      throw new Error('Parent AI connection is unavailable.');
    }
    const response = await request('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${connection.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        instructions: `${instruction}\nStudent context: grade ${context.grade}; subject ${context.subject}; topic ${context.topic}.`,
        input: messages,
        store: false,
        max_output_tokens: 800,
      }),
    });
    if (!response.ok) {
      const error = new Error('AI provider request failed.');
      if (response.status === 401) error.code = 'PARENT_CONNECTION_REVOKED';
      throw error;
    }
    const result = await response.json();
    const outputText =
      typeof result.output_text === 'string'
        ? result.output_text
        : result.output
            ?.filter((item) => item.type === 'message')
            .flatMap((item) => item.content || [])
            .filter((item) => item.type === 'output_text')
            .map((item) => item.text)
            .join('');
    if (typeof outputText !== 'string' || !outputText.trim()) {
      throw new Error('AI provider returned no text.');
    }
    return outputText;
  };
}
