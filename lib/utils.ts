export function getInitials(name: string, fallback = "A") {
  // Skips titles like "Dr." / "Mrs."
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w && !/\.$/.test(w));
  if (words.length === 0) return fallback.charAt(0).toUpperCase() || "A";
  return words
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

// Approximate Nigerian calendar: Sep–Dec, Jan–Apr, May–Aug
export function getSessionLabel(date = new Date()) {
  const m = date.getMonth();
  const y = date.getFullYear();
  const startYear = m >= 8 ? y : y - 1;
  return `${startYear}/${startYear + 1}`;
}

export function getAcademicSession(date = new Date()) {
  const m = date.getMonth();
  const term = m >= 8 ? "First Term" : m <= 3 ? "Second Term" : "Third Term";
  return `${getSessionLabel(date)} Academic Year · ${term}`;
}