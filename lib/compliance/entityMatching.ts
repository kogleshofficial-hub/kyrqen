export type EntityNameMatch = {
  normalizedLeft: string;
  normalizedRight: string;
  similarity: number;
  exact: boolean;
  likelyVariant: boolean;
};

/**
 * Normalize common legal designator spellings without discarding the designator.
 * "Limited" and "Ltd" are treated as variants, but "Ltd" and "Inc" remain distinct.
 */
export function normalizeEntityName(value: string): string {
  const words = value
    .normalize("NFKD")
    .replace(/[\\u0300-\\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\\s+/)
    .filter(Boolean);

  const normalized: string[] = [];
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    const next = words[index + 1];

    if (word === "sendirian" && next === "berhad") {
      normalized.push("sdn", "bhd");
      index += 1;
      continue;
    }

    const aliases: Record<string, string> = {
      limited: "ltd",
      ltd: "ltd",
      incorporated: "inc",
      inc: "inc",
      corporation: "corp",
      corp: "corp",
      company: "co",
      co: "co"
    };
    normalized.push(aliases[word] ?? word);
  }

  return normalized.join(" ");
}

function levenshteinDistance(left: string, right: string): number {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);

  for (let i = 1; i <= left.length; i += 1) {
    let diagonal = row[0];
    row[0] = i;

    for (let j = 1; j <= right.length; j += 1) {
      const previous = row[j];
      row[j] = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        diagonal + (left[i - 1] === right[j - 1] ? 0 : 1)
      );
      diagonal = previous;
    }
  }

  return row[right.length];
}

function tokenDiceSimilarity(left: string, right: string): number {
  const leftTokens = new Set(left.split(" ").filter(Boolean));
  const rightTokens = new Set(right.split(" ").filter(Boolean));
  if (!leftTokens.size || !rightTokens.size) return 0;

  const shared = [...leftTokens].filter((token) => rightTokens.has(token)).length;
  return (2 * shared) / (leftTokens.size + rightTokens.size);
}

/**
 * Returns a conservative lexical similarity signal, not proof that two legal
 * entities are the same. A likely variant must always be reviewed by a person.
 */
export function compareEntityNames(left: string, right: string): EntityNameMatch {
  const normalizedLeft = normalizeEntityName(left);
  const normalizedRight = normalizeEntityName(right);
  const exact = normalizedLeft.length > 0 && normalizedLeft === normalizedRight;

  if (!normalizedLeft || !normalizedRight) {
    return {
      normalizedLeft,
      normalizedRight,
      similarity: 0,
      exact: false,
      likelyVariant: false
    };
  }

  const longest = Math.max(normalizedLeft.length, normalizedRight.length, 1);
  const editSimilarity = 1 - levenshteinDistance(normalizedLeft, normalizedRight) / longest;
  const tokenSimilarity = tokenDiceSimilarity(normalizedLeft, normalizedRight);
  const similarity = exact ? 1 : Math.max(editSimilarity, tokenSimilarity);

  return {
    normalizedLeft,
    normalizedRight,
    similarity: Math.round(similarity * 100),
    exact,
    likelyVariant: !exact && similarity >= 0.72
  };
}
