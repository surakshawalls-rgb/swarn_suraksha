export type Intent = {
  kind: 'note' | 'checklist' | 'event' | 'quote';
  text: string;
  grams: string;
  purity: string;
  metal: string;
};

export function classify(raw: string): Intent | null {
  const text = raw.trim().replace(/[०-९]/g, (c) => String(c.charCodeAt(0) - 2406));
  if (
    !text ||
    text.length > 2000 ||
    /\b(delete|execute|sql|drop|transfer|send|pay|bill|invoice)\b|भुगतान|हटाओ/i.test(text)
  )
    return null;
  const choices: Intent['kind'][] = [];
  if (/\b(estimate|quotation|quote)\b|कोटेशन|अनुमान/i.test(text)) choices.push('quote');
  if (/check\s*list|चेकलिस्ट|सूची/i.test(text)) choices.push('checklist');
  if (/\b(note|diary)\b|नोट|डायरी/i.test(text)) choices.push('note');
  if (/\b(event|meeting|calendar|remind|reminder)\b|याद दिला|मीटिंग/i.test(text)) choices.push('event');
  if (choices.length !== 1) return null;
  const weights = [...text.matchAll(/(?:^|\s)(\d+(?:\.\d{1,4})?)\s*(?:grams?\b|gm?\b|ग्राम)/gi)];
  const purities = [...text.matchAll(/\b(24|22|20|18|16)\s*(?:k\b|कैरेट)/gi)];
  const gold = /\b(gold|sona|sone)\b|सोना|सोने/i.test(text);
  const silver = /\b(silver|chandi)\b|चांदी|चाँदी/i.test(text);
  const metal = gold === silver ? '' : gold ? 'gold' : 'silver';
  return {
    kind: choices[0],
    text,
    metal,
    grams: weights.length === 1 ? weights[0][1] : '',
    purity: purities.length === 1 && metal === 'gold' ? purities[0][1] + 'K' : '',
  };
}
