import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from "obscenity";

export const ALLOWED = /^[A-Za-z0-9 \r\n,./?!]+$/;

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });

export function hasBadLanguage(text) {
  const joined = text.replace(/\b(?:[A-Za-z0-9][ ,./?]+){2,}[A-Za-z0-9]\b/g, (run) => run.replace(/[ ,./?]+/g, ""));
  return matcher.hasMatch(text) || matcher.hasMatch(joined);
}

const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]{2,}\.(com|net|org|gg|io|xyz|ru|me|co)\b)/i;
const CODE = /(onerror|onload|atob|srcx|img\s*src|script\s*src|javascript)/i;

export function isSpam(text) {
  const words = text.toLowerCase().split(/[\s,./?!]+/).filter(Boolean);
  if (LINK.test(text) || CODE.test(text)) return true;
  if (text.split(/\s+/).some((word) => word.length > 30)) return true;
  if (/(.)\1{7,}/.test(text)) return true;
  if (/\b(\w+)\b(?:[\s,./?!]+\1\b){4,}/i.test(text)) return true;
  return words.length >= 12 && new Set(words).size / words.length < 0.35;
}
