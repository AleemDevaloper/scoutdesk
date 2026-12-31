const person = "(?:human(?!\\s+resources?\\b)|person|agent|representative|manager|support)";
const explicitHumanRequest = new RegExp(
  `^\\s*${person}\\s*[.!?]*\\s*$|\\b(?:need|want|prefer)\\s+(?:to\\s+(?:speak|talk|connect)(?:\\s+with)?\\s+)?(?:a\\s+|an\\s+)?${person}\\b|\\b(?:speak|talk|connect|transfer|escalate|put\\s+me\\s+through)\\b.{0,45}\\b${person}\\b|\\b(?:live\\s+agent|real\\s+person|customer\\s+support\\s+representative)\\b`,
  "i",
);
const sensitiveIssue = /\b(?:complaint|refund|chargeback|dispute|lawyer|legal\s+action|emergency|harassment|fraud)\b|\b(?:cancel|close|terminate)\s+(?:my|the)\s+(?:account|subscription|booking|order)\b/i;

export function requiresHumanFollowup(value) {
  const text = String(value || "");
  return explicitHumanRequest.test(text) || sensitiveIssue.test(text);
}
