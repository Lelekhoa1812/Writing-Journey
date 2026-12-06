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
export const chat = (body) => json('/chat-assist', { method: 'POST', body });
export const resetChat = (sessionId) => request('/chat-reset', { method: 'POST', body: { sessionId } });
export const forgetMe = () => request('/memory', { method: 'DELETE' });
export async function speak(text) {
  const response = await request('/tts', { method: 'POST', body: { text } });
  return response.blob();
}
