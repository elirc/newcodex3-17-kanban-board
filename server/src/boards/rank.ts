const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const base = alphabet.length;
const minChar = alphabet[0]!;
const maxChar = alphabet[base - 1]!;

function charIndex(value: string, position: number, fallback: string): number {
  return alphabet.indexOf(value[position] ?? fallback);
}

export function rankBetween(before?: string | null, after?: string | null): string {
  if (before && after && before >= after) {
    throw new Error("before rank must be lower than after rank");
  }

  let prefix = "";
  let position = 0;

  while (true) {
    const low = charIndex(before ?? "", position, minChar);
    const high = charIndex(after ?? "", position, maxChar);

    if (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      return prefix + alphabet[middle];
    }

    prefix += before?.[position] ?? minChar;
    position += 1;
  }
}

export function initialRank(index: number): string {
  return rankBetween(index === 0 ? null : alphabet[Math.min(index, base - 2)], null);
}
