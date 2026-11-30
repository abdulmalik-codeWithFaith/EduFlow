export function getInitials(name: string, fallback = "A") {
  // Skips titles like "Dr.", "Mrs", "Miss", "Alhaji"
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w && !/^(mr|mrs|ms|miss|dr|prof|chief|alhaji|alhaja|mal|pastor|engr|barr|hon)\.?$/i.test(w));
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

const AVATAR_PALETTE = [
  "bg-emerald-500", "bg-blue-500", "bg-violet-500", "bg-orange-500", "bg-pink-500",
  "bg-red-500", "bg-teal-500", "bg-indigo-500", "bg-amber-500", "bg-purple-500", "bg-cyan-500",
];

/** Stable colour per person, derived from their name */
export function avatarColorFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[h % AVATAR_PALETTE.length];
}