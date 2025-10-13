const BANNED_PHRASES = [
  "free shipping",
  "best seller",
  "guaranteed",
  "100% satisfaction",
  "click here",
];

const BANNED_CHARS = ["!", "#", "$", "%", "^", "*", "®", "™"];

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_RE = /(\+?\d[\d\s\-()]{7,}\d)/; // loose phone pattern

export function checkTitle(title: string): string[] {
  const flags: string[] = [];
  if (title.length > 200) flags.push("Title exceeds 200 characters");
  if (title.length > 80) flags.push("Title >80 chars (mobile truncation risk)");
  const lower = title.toLowerCase();
  for (const phrase of BANNED_PHRASES) {
    if (lower.includes(phrase)) flags.push(`Promotional phrase: "${phrase}"`);
  }
  for (const ch of BANNED_CHARS) {
    if (title.includes(ch)) flags.push(`Disallowed character: ${ch}`);
  }
  if (EMAIL_RE.test(title) || PHONE_RE.test(title))
    flags.push("Contact info not allowed in title");
  return flags;
}

export function checkBullets(bullets: string[]): string[] {
  const flags: string[] = [];
  if (bullets.length !== 5) flags.push("Must provide exactly 5 bullet points");
  bullets.forEach((b, i) => {
    if (b.length < 180) flags.push(`Bullet ${i + 1} under 180 chars`);
    if (b.length > 250) flags.push(`Bullet ${i + 1} exceeds 250 chars`);
    if (EMAIL_RE.test(b) || PHONE_RE.test(b))
      flags.push(`Bullet ${i + 1} contains contact info`);
  });
  return flags;
}

export function checkDescription(desc: string): string[] {
  const flags: string[] = [];
  if (desc.length > 1200) flags.push("Description exceeds 1,200 characters");
  if (EMAIL_RE.test(desc) || PHONE_RE.test(desc))
    flags.push("Description contains contact info");
  return flags;
}

export function validateAll(input: {
  title: string;
  bullets: string[];
  description: string;
}) {
  const flags = [
    ...checkTitle(input.title),
    ...checkBullets(input.bullets),
    ...checkDescription(input.description),
  ];
  return { is_compliant: flags.length === 0, flags };
}
