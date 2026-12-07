// Every call goes to the same origin. The learner id travels in an httpOnly cookie the page never reads.

async function request(path, { method = 'GET', body, signal } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw Object.assign(new Error('The desk could not be reached. Check your connection and try again.'), { status: 0 });
  }
  if (!response.ok) {
    let message = 'Something went wrong. Try again.';
    try {
      const data = await response.json();
      message = data.error || message;
    } catch (error) {
      // Keep the default message.
    }
    throw Object.assign(new Error(message), { status: response.status });
  }
  return response;
}

const json = async (path, options) => (await request(path, options)).json();

export const getCatalog = () => json('/catalog');
export const generateQuestion = (body) => json('/generate-question', { method: 'POST', body });
export const evaluate = (body) => json('/evaluate', { method: 'POST', body });

// Reads the NDJSON stream from /evaluate. onScore receives the partial report as soon as the marks are in;
// the promise resolves with the full report. Validation errors arrive as normal JSON errors before streaming starts.
export async function evaluateStreamed(body, { onScore } = {}) {
  const response = await request('/evaluate?stream=1', { method: 'POST', body });
  if (!response.body?.getReader) return response.json();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let report = null;
  const handle = (line) => {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    if (event.type === 'score') onScore?.(event.data);
    else if (event.type === 'report') report = event.data;
    else if (event.type === 'error') throw Object.assign(new Error(event.data?.error || 'Something went wrong. Try again.'), { status: event.data?.status || 500 });
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newline = buffer.indexOf('\n');
    while (newline >= 0) {
      handle(buffer.slice(0, newline));
      buffer = buffer.slice(newline + 1);
      newline = buffer.indexOf('\n');
    }
  }
  buffer += decoder.decode();
  handle(buffer);
  if (!report) throw Object.assign(new Error('The marking was interrupted. Try again.'), { status: 0 });
  return report;
}
export const chat = (body) => json('/chat-assist', { method: 'POST', body });
export const resetChat = (sessionId) => request('/chat-reset', { method: 'POST', body: { sessionId } });
export const forgetMe = () => request('/memory', { method: 'DELETE' });
export async function speak(text) {
  const response = await request('/tts', { method: 'POST', body: { text } });
  return response.blob();
}
