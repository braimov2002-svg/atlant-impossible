/** Several remarks as one line that begins like a sentence. */
export const line = (parts: (string | false | undefined)[]) => {
  const text = parts.filter(Boolean).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
