// Rules for text that visitors send: plain characters only, and no bad language.
import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from "obscenity";

// Letters, numbers, spaces, line breaks and , . / ? !
export const ALLOWED = /^[A-Za-z0-9 \r\n,./?!]+$/;

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });

export function hasBadLanguage(text) {
  // Also check with separators removed from spelled-out words such as "f u c k" or "f.u.c.k".
  const joined = text.replace(/\b(?:[A-Za-z0-9][ ,./?]+){2,}[A-Za-z0-9]\b/g, (run) => run.replace(/[ ,./?]+/g, ""));
  return matcher.hasMatch(text) || matcher.hasMatch(joined);
}
