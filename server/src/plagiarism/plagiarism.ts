// Finds students whose answers are too similar to each other (copying between students).
//
// How it works:
// 1. Each answer is cut into overlapping 3-word phrases ("shingles"):
//    "a rest api uses http" -> "a rest api", "rest api uses", "api uses http"
//    Phrases that come from the question itself are removed, so quoting the task is not copying.
// 2. Every pair of students is compared in three ways. One is enough to flag the pair:
//    - similarity    = shared phrases / all phrases of both     (the whole answers look alike)
//    - overlap       = shared phrases / phrases of the shorter  (one answer is inside the other)
//    - longest match = the longest passage both wrote word for word
//                      (12+ same words in a row almost never happens by chance)

const SHINGLE_SIZE = 3;
export const MIN_WORDS = 8; // shorter answers are skipped: "useState" written by everyone is not copying
const DEFAULT_THRESHOLD = 0.5; // flag a pair at 50% similarity
const OVERLAP_THRESHOLD = 0.8; // or when 80% of the shorter answer appears in the other one
const LONG_MATCH_WORDS = 12; // or when 12+ words in a row are the same

// "Hello, World!  It's me" -> ["hello", "world", "it's", "me"]
export function toWords(text: any): string[] {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\s]/gu, ' ') // keep letters (any language), numbers and apostrophes
    .split(/\s+/)
    .filter(Boolean);
}

// The phrase starting at every word position: ["a rest api", "rest api uses", ...]
function toShingleList(words: string[]) {
  const list = [];
  for (let i = 0; i + SHINGLE_SIZE <= words.length; i++) {
    list.push(words.slice(i, i + SHINGLE_SIZE).join(' '));
  }
  return list;
}

// Longest passage of `a` whose phrases all appear in `b`, one after another
function longestSharedPassage(a: any, b: any) {
  let best = { start: 0, length: 0 };
  let start = 0;
  let length = 0;
  for (let i = 0; i < a.shingleList.length; i++) {
    if (b.shingles.has(a.shingleList[i])) {
      if (length === 0) start = i;
      length++;
      if (length > best.length) best = { start, length };
    } else {
      length = 0;
    }
  }
  if (best.length === 0) return '';
  // n phrases in a row cover n + 2 words
  return a.words.slice(best.start, best.start + best.length + SHINGLE_SIZE - 1).join(' ');
}

// answers: [{ studentId, name, rollNo, ref, text }], question: the task text (its phrases are ignored)
// Gives back the pairs that look copied, most similar first.
export function findSimilarPairs(answers: any[], question = '', threshold = DEFAULT_THRESHOLD) {
  const questionShingles = new Set(toShingleList(toWords(question)));

  const prepared: any[] = [];
  for (const answer of answers) {
    const words = toWords(answer.text);
    if (words.length < MIN_WORDS) continue;
    // Phrases from the question do not count (marked null so the positions stay in place)
    const shingleList = toShingleList(words).map((s) => (questionShingles.has(s) ? null : s));
    const shingles = new Set(shingleList.filter(Boolean));
    if (shingles.size === 0) continue; // the answer only repeats the question
    prepared.push({ ...answer, words, shingleList, shingles });
  }

  const pairs: any[] = [];
  for (let i = 0; i < prepared.length; i++) {
    for (let j = i + 1; j < prepared.length; j++) {
      const a = prepared[i];
      const b = prepared[j];
      // "small" is the answer with fewer phrases, "big" the other one
      let small = a;
      let big = b;
      if (a.shingles.size > b.shingles.size) {
        small = b;
        big = a;
      }

      let shared = 0;
      for (const s of small.shingles) if (big.shingles.has(s)) shared++;
      if (shared === 0) continue;

      const similarity = shared / (a.shingles.size + b.shingles.size - shared);
      const overlap = shared / small.shingles.size;
      const matchedText = longestSharedPassage(small, big);
      const longestMatchWords = matchedText ? matchedText.split(' ').length : 0;

      if (similarity < threshold && overlap < OVERLAP_THRESHOLD && longestMatchWords < LONG_MATCH_WORDS) continue;

      pairs.push({
        // ref = the submission or attempt id, so the frontend can open both answers
        studentA: { id: a.studentId, name: a.name, rollNo: a.rollNo, ref: a.ref },
        studentB: { id: b.studentId, name: b.name, rollNo: b.rollNo, ref: b.ref },
        similarity: Math.round(similarity * 100), // percent
        overlap: Math.round(overlap * 100), // percent
        longestMatchWords,
        matchedText, // evidence for the teacher
      });
    }
  }
  return pairs.sort((x, y) => y.similarity - x.similarity || y.longestMatchWords - x.longestMatchWords);
}

// Read ?threshold=60 (percent) from the request, or use the default
export function readThreshold(value: any) {
  if (value === undefined) return DEFAULT_THRESHOLD;
  const percent = Number(value);
  if (!Number.isFinite(percent) || percent < 1 || percent > 100) return null;
  return percent / 100;
}

