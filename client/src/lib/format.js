export function escapeHTML(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function renderSafeMarkdown(md = '') {
  return escapeHTML(md)
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/~~(.*?)~~/g, '<del>$1</del>')
    .replace(/\n/g, '<br>');
}

// The corrector marks deletions and insertions two ways. Both become plain spans after escaping.
export function renderCorrectedDraft(text = '') {
  const marked = String(text)
    .replace(/<->/g, '\x01').replace(/<\/->/g, '\x02')
    .replace(/<\+>/g, '\x03').replace(/<\/\+>/g, '\x04');
  return escapeHTML(marked)
    .replace(/\x01([\s\S]*?)\x02/g, '<span class="del">$1</span>')
    .replace(/\x03([\s\S]*?)\x04/g, '<span class="ins">$1</span>')
    .replace(/~~([\s\S]*?)~~/g, '<span class="del">$1</span>')
    .replace(/\*\*([\s\S]*?)\*\*/g, '<span class="ins">$1</span>')
    .replace(/[\x01-\x04]/g, '')
    .replace(/\n/g, '<br>');
}

export function escapeMessage(value = '') {
  return renderSafeMarkdown(value);
}
