import Fuse from "fuse.js";
import { GoogleGenerativeAI } from "@google/generative-ai";
import type { Profile, Mappings, MatchResult } from "./types";

const SEMANTIC_MAP: Record<string, string[]> = {
  name: ["name", "full name", "your name", "candidate name", "applicant name"],
  college_name: ["college", "college name", "institution", "institute", "university", "university name", "school name"],
  cgpa: ["cgpa", "gpa", "grade", "percentage", "marks", "aggregate", "score"],
  official_email: ["official email", "college email", "institute email", "university email", "edu email", "official mail"],
  personal_email: ["personal email", "email", "e-mail", "email address", "mail", "email id", "gmail"],
  phone: ["phone", "mobile", "contact", "phone number", "mobile number", "contact number", "cell", "whatsapp"],
  admission_number: ["admission", "admission number", "admission no", "adm no", "enrollment number", "enrollment no"],
  college_roll_no: ["roll", "roll number", "roll no", "college roll", "class roll", "student id", "registration number", "reg no"],
  github: ["github", "git", "github profile", "github link", "github url", "github account", "repository"],
  linkedin: ["linkedin", "linked in", "linkedin profile", "linkedin url", "linkedin link", "linkedin account"],
  current_place: ["current location", "current city", "current place", "where do you live", "city", "location", "residing"],
  place_preference: ["place preference", "preferred location", "preferred city", "work location", "location preference", "where do you want to work"],
  skills: ["skills", "technical skills", "technologies", "tech stack", "programming languages", "tools", "competencies"],
  experience: ["experience", "work experience", "work history", "professional experience", "employment", "career", "job experience"],
  internships: ["internship", "internships", "intern", "training", "industrial training", "summer training", "work placement"],
  education: ["education", "qualification", "degree", "academic", "academic background"],
  projects: ["projects", "project", "portfolio", "work samples", "personal projects", "side projects", "assignments"],
};

function flattenProfile(profile: Profile): Record<string, string> {
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(profile.personal)) {
    flat[key] = String(value);
  }
  for (const [key, value] of Object.entries(profile.knowledge_base)) {
    flat[key] = Array.isArray(value) ? value.join(", ") : String(value);
  }
  return flat;
}

function checkLearnedMappings(
  questionLabel: string,
  mappings: Mappings,
  profileData: Record<string, string>
): MatchResult | null {
  const normalizedQuestion = questionLabel.toLowerCase().trim();
  const mappedKey = mappings.learned_mappings[normalizedQuestion];
  if (mappedKey && profileData[mappedKey]) {
    return {
      question: questionLabel,
      answer: profileData[mappedKey],
      method: "Exact Match",
      confidence: 1.0,
    };
  }
  return null;
}

function fuzzyMatch(
  questionLabel: string,
  profileData: Record<string, string>
): MatchResult | null {
  const keys = Object.keys(profileData).map((key) => ({
    key,
    label: key.replace(/_/g, " "),
  }));

  const fuse = new Fuse(keys, {
    keys: ["label", "key"],
    threshold: 0.4,
    includeScore: true,
  });

  const results = fuse.search(questionLabel);

  if (results.length > 0 && results[0].score !== undefined && results[0].score < 0.4) {
    const matchedKey = results[0].item.key;
    return {
      question: questionLabel,
      answer: profileData[matchedKey],
      method: "Exact Match",
      confidence: 1 - (results[0].score ?? 0),
    };
  }

  return null;
}

function semanticMatch(
  questionLabel: string,
  profileData: Record<string, string>
): MatchResult | null {
  const normalizedQuestion = questionLabel.toLowerCase().trim();

  for (const [dataKey, keywords] of Object.entries(SEMANTIC_MAP)) {
    for (const keyword of keywords) {
      if (normalizedQuestion.includes(keyword) && profileData[dataKey]) {
        return {
          question: questionLabel,
          answer: profileData[dataKey],
          method: "Semantic Match",
          confidence: 0.75,
        };
      }
    }
  }

  return null;
}

async function geminiMatch(
  questionLabel: string,
  profile: Profile
): Promise<MatchResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    return {
      question: questionLabel,
      answer: "",
      method: "Not Found",
      confidence: 0,
    };
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const prompt = `You are filling a job application form. Below is the applicant's stored profile data. Use ONLY this data to answer. Do NOT ask questions back. Do NOT request clarification. Return ONLY the answer text.

Context: We are auto-filling a job form. These are the applicant's details. Answer directly from the stored data.

If the question is about experience, internships, or work history, provide the relevant summary from the profile.
If no matching data exists, respond with exactly: NO_MATCH

Form Question: "${questionLabel}"

Stored Profile Data:
${JSON.stringify(profile, null, 2)}`;

    const result = await model.generateContent(prompt);
    const response = result.response.text().trim();

    if (response === "NO_MATCH" || !response) {
      return {
        question: questionLabel,
        answer: "",
        method: "Not Found",
        confidence: 0,
      };
    }

    return {
      question: questionLabel,
      answer: response,
      method: "Gemini AI",
      confidence: 0.85,
    };
  } catch (error) {
    console.error("Gemini API error:", error);
    return {
      question: questionLabel,
      answer: "",
      method: "Not Found",
      confidence: 0,
    };
  }
}

// ---------------------------------------------------------------------------
// Option picking — for radio, checkbox, dropdown questions
// ---------------------------------------------------------------------------

/**
 * Given a profile answer string and a list of option labels, pick the single
 * best option using: AI first → fallback to code (learned, exact, fuzzy, token overlap).
 */
export async function pickBestOption(
  questionLabel: string,
  options: string[],
  profile: Profile,
  mappings: Mappings
): Promise<MatchResult> {
  // Step 1: Try AI first
  const aiResult = await geminiPickOption(questionLabel, options, profile);
  if (aiResult.answer && aiResult.method === "Gemini AI") return aiResult;

  // Step 2: Fallback to code
  const profileData = flattenProfile(profile);

  const learned = mappings.learned_mappings[questionLabel.toLowerCase().trim()];
  if (learned) {
    const exact = options.find((o) => o.toLowerCase() === learned.toLowerCase());
    if (exact) {
      return { question: questionLabel, answer: exact, method: "Exact Match", confidence: 1.0 };
    }
  }

  const relevantData = resolveRelevantData(questionLabel, profileData);
  if (relevantData) {
    const normalizedData = relevantData.toLowerCase();
    for (const opt of options) {
      const normalizedOpt = opt.toLowerCase().trim();
      if (normalizedOpt === normalizedData || normalizedData.includes(normalizedOpt) || normalizedOpt.includes(normalizedData)) {
        return { question: questionLabel, answer: opt, method: "Exact Match", confidence: 0.95 };
      }
    }

    const fuse = new Fuse(options.map((o) => ({ label: o })), {
      keys: ["label"],
      threshold: 0.5,
      includeScore: true,
    });
    const fuseHits = fuse.search(relevantData);
    if (fuseHits.length > 0 && fuseHits[0].score !== undefined && fuseHits[0].score < 0.5) {
      return {
        question: questionLabel,
        answer: fuseHits[0].item.label,
        method: "Exact Match",
        confidence: 1 - (fuseHits[0].score ?? 0),
      };
    }

    const dataTokens = new Set(normalizedData.split(/[\s,>|;]+/).filter(Boolean));
    let bestOpt = "";
    let bestOverlap = 0;
    for (const opt of options) {
      const optTokens = opt.toLowerCase().split(/[\s,>|;]+/).filter(Boolean);
      const overlap = optTokens.filter((t) => dataTokens.has(t)).length;
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestOpt = opt;
      }
    }
    if (bestOverlap > 0) {
      return {
        question: questionLabel,
        answer: bestOpt,
        method: "Semantic Match",
        confidence: 0.7,
      };
    }
  }

  return aiResult;
}

/**
 * For checkbox questions — pick ALL applicable options.
 * AI first → fallback to code.
 */
export async function pickBestOptions(
  questionLabel: string,
  options: string[],
  profile: Profile,
  mappings: Mappings
): Promise<MatchResult> {
  // Step 1: Try AI first
  const aiResult = await geminiPickMultipleOptions(questionLabel, options, profile);
  if (aiResult.answer && aiResult.method === "Gemini AI") return aiResult;

  // Step 2: Fallback to code
  const profileData = flattenProfile(profile);
  const relevantData = resolveRelevantData(questionLabel, profileData);
  const selected: string[] = [];
  let method: MatchResult["method"] = "Semantic Match";

  if (relevantData) {
    const normalizedData = relevantData.toLowerCase();
    const dataTokens = new Set(normalizedData.split(/[\s,>|;]+/).filter(Boolean));

    for (const opt of options) {
      const normalizedOpt = opt.toLowerCase().trim();
      if (normalizedData.includes(normalizedOpt) || normalizedOpt.includes(normalizedData)) {
        selected.push(opt);
        continue;
      }
      const optTokens = normalizedOpt.split(/[\s,>|;]+/).filter(Boolean);
      const overlap = optTokens.filter((t) => dataTokens.has(t)).length;
      if (overlap > 0 && overlap >= optTokens.length * 0.5) {
        selected.push(opt);
      }
    }

    if (selected.length > 0) {
      return {
        question: questionLabel,
        answer: selected.join(", "),
        method,
        confidence: 0.75,
      };
    }
  }

  return aiResult;
}

/**
 * Resolve which profile data field is most relevant to a question label.
 */
function resolveRelevantData(questionLabel: string, profileData: Record<string, string>): string | null {
  const normalizedQ = questionLabel.toLowerCase().trim();

  // Semantic map check
  for (const [dataKey, keywords] of Object.entries(SEMANTIC_MAP)) {
    for (const kw of keywords) {
      if (normalizedQ.includes(kw) && profileData[dataKey]) {
        return profileData[dataKey];
      }
    }
  }

  // Fuse.js against profile keys
  const keys = Object.keys(profileData).map((key) => ({ key, label: key.replace(/_/g, " ") }));
  const fuse = new Fuse(keys, { keys: ["label", "key"], threshold: 0.4, includeScore: true });
  const hits = fuse.search(questionLabel);
  if (hits.length > 0 && hits[0].score !== undefined && hits[0].score < 0.4) {
    return profileData[hits[0].item.key];
  }

  return null;
}

async function geminiPickOption(
  questionLabel: string,
  options: string[],
  profile: Profile
): Promise<MatchResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    return { question: questionLabel, answer: "", method: "Not Found", confidence: 0 };
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const prompt = `You are filling a job application form. Below is the applicant's stored profile data. Use ONLY this data. Do NOT ask questions back. Answer directly.

Context: We are auto-filling a job form. Pick the SINGLE best option from the list that matches the applicant's details.

RULES:
- Reply with ONLY the exact option text, copied character-for-character from the list below.
- If none fit, reply with exactly: NO_MATCH

Question: "${questionLabel}"

Available Options:
${options.map((o, i) => `${i + 1}. ${o}`).join("\n")}

Stored Profile Data:
${JSON.stringify(profile, null, 2)}`;

    const result = await model.generateContent(prompt);
    const response = result.response.text().trim();

    if (response === "NO_MATCH" || !response) {
      return { question: questionLabel, answer: "", method: "Not Found", confidence: 0 };
    }

    // Validate AI returned one of the actual options (fuzzy match to handle minor differences)
    const fuse = new Fuse(options, { threshold: 0.3, includeScore: true });
    const validated = fuse.search(response);
    if (validated.length > 0) {
      return { question: questionLabel, answer: validated[0].item, method: "Gemini AI", confidence: 0.85 };
    }

    // If the raw response is close enough to an option, use it
    const directMatch = options.find((o) => o.toLowerCase() === response.toLowerCase());
    return {
      question: questionLabel,
      answer: directMatch || response,
      method: "Gemini AI",
      confidence: directMatch ? 0.85 : 0.6,
    };
  } catch (error) {
    console.error("Gemini option picker error:", error);
    return { question: questionLabel, answer: "", method: "Not Found", confidence: 0 };
  }
}

async function geminiPickMultipleOptions(
  questionLabel: string,
  options: string[],
  profile: Profile
): Promise<MatchResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    return { question: questionLabel, answer: "", method: "Not Found", confidence: 0 };
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const prompt = `You are filling a job application form. Below is the applicant's stored profile data. Use ONLY this data. Do NOT ask questions back. Answer directly.

Context: We are auto-filling a job form. Pick ALL options from the list that match the applicant's details.

RULES:
- Reply with ONLY the exact option texts, one per line, copied character-for-character.
- If none fit, reply with exactly: NO_MATCH

Question: "${questionLabel}"

Available Options:
${options.map((o, i) => `${i + 1}. ${o}`).join("\n")}

Stored Profile Data:
${JSON.stringify(profile, null, 2)}`;

    const result = await model.generateContent(prompt);
    const response = result.response.text().trim();

    if (response === "NO_MATCH" || !response) {
      return { question: questionLabel, answer: "", method: "Not Found", confidence: 0 };
    }

    const lines = response.split("\n").map((l) => l.replace(/^\d+\.\s*/, "").trim()).filter(Boolean);
    const validated: string[] = [];
    const fuse = new Fuse(options, { threshold: 0.3, includeScore: true });

    for (const line of lines) {
      const hits = fuse.search(line);
      if (hits.length > 0) {
        validated.push(hits[0].item);
      }
    }

    if (validated.length > 0) {
      return { question: questionLabel, answer: validated.join(", "), method: "Gemini AI", confidence: 0.85 };
    }

    return { question: questionLabel, answer: "", method: "Not Found", confidence: 0 };
  } catch (error) {
    console.error("Gemini multi-option picker error:", error);
    return { question: questionLabel, answer: "", method: "Not Found", confidence: 0 };
  }
}

// ---------------------------------------------------------------------------
// Batch AI: scrape all → AI answers all → then code fallback → then ask user
// ---------------------------------------------------------------------------

export interface ScrapedQuestion {
  label: string;
  type: string;
  options: string[];
}

/**
 * Step 1: Send all questions + options to AI in one call. Returns Map<questionLabel, answer>.
 * Empty string = AI said NO_MATCH.
 */
export async function batchGeminiAnswer(
  questions: ScrapedQuestion[],
  profile: Profile
): Promise<Record<string, string>> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    return {};
  }

  if (questions.length === 0) return {};

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const questionsBlock = questions
      .map((q, i) => {
        const opts = q.options.length > 0 ? `\n  Options: ${q.options.join(", ")}` : "";
        return `${i + 1}. [${q.type}] ${q.label}${opts}`;
      })
      .join("\n");

    const prompt = `You are filling a job application form. Below is the applicant's stored profile data. Use ONLY this data. Do NOT ask questions back. Answer directly.

We scraped all form questions. For each question, provide the answer from the profile.
- For text/textarea: return the exact text to fill.
- For radio/dropdown: return the EXACT option text from the Options list (copy character-for-character).
- For checkbox: return selected options separated by commas.

If no matching data exists for a question, respond with NO_MATCH for that question.

Return a JSON object only. Use the question number as key: { "0": "answer or NO_MATCH", "1": "...", ... }
Use 0-based index: question 1 = "0", question 2 = "1", etc.

Form Questions:
${questionsBlock}

Stored Profile Data:
${JSON.stringify(profile, null, 2)}`;

    const result = await model.generateContent(prompt);
    let text = result.response.text().trim();
    text = text.replace(/^```json\s*/i, "").replace(/\s*```\s*$/i, "");

    const parsed = JSON.parse(text) as Record<string, string>;
    const byLabel: Record<string, string> = {};
    questions.forEach((q, i) => {
      const key = String(i);
      const val = parsed[key] ?? parsed[String(i + 1)] ?? "";
      byLabel[q.label] = typeof val === "string" ? val : "";
    });
    return byLabel;
  } catch (error) {
    console.error("Batch Gemini error:", error);
    return {};
  }
}

/**
 * Step 2: Code-only fallback (no AI). Used when AI returned NO_MATCH.
 */
export function resolveWithCode(
  questionLabel: string,
  questionType: string,
  options: string[],
  profile: Profile,
  mappings: Mappings
): MatchResult {
  const profileData = flattenProfile(profile);

  const learned = checkLearnedMappings(questionLabel, mappings, profileData);
  if (learned) return learned;

  const isOptionType = ["radio", "checkbox", "dropdown"].includes(questionType);
  if (isOptionType && options.length > 0) {
    if (questionType === "checkbox") {
      const result = codeOnlyPickOptions(questionLabel, options, profileData);
      return result;
    }
    const result = codeOnlyPickOption(questionLabel, options, profileData);
    return result;
  }

  const fuseResult = fuzzyMatch(questionLabel, profileData);
  if (fuseResult) return fuseResult;

  const semResult = semanticMatch(questionLabel, profileData);
  if (semResult) return semResult;

  return {
    question: questionLabel,
    answer: "",
    method: "Not Found",
    confidence: 0,
  };
}

function codeOnlyPickOption(
  questionLabel: string,
  options: string[],
  profileData: Record<string, string>
): MatchResult {
  const relevantData = resolveRelevantData(questionLabel, profileData);
  if (!relevantData) {
    return { question: questionLabel, answer: "", method: "Not Found", confidence: 0 };
  }
  const normalizedData = relevantData.toLowerCase();
  for (const opt of options) {
    const normalizedOpt = opt.toLowerCase().trim();
    if (normalizedOpt === normalizedData || normalizedData.includes(normalizedOpt) || normalizedOpt.includes(normalizedData)) {
      return { question: questionLabel, answer: opt, method: "Exact Match", confidence: 0.95 };
    }
  }
  const fuse = new Fuse(options.map((o) => ({ label: o })), { keys: ["label"], threshold: 0.5, includeScore: true });
  const fuseHits = fuse.search(relevantData);
  if (fuseHits.length > 0 && fuseHits[0].score !== undefined && fuseHits[0].score < 0.5) {
    return { question: questionLabel, answer: fuseHits[0].item.label, method: "Exact Match", confidence: 1 - (fuseHits[0].score ?? 0) };
  }
  const dataTokens = new Set(normalizedData.split(/[\s,>|;]+/).filter(Boolean));
  let bestOpt = "";
  let bestOverlap = 0;
  for (const opt of options) {
    const optTokens = opt.toLowerCase().split(/[\s,>|;]+/).filter(Boolean);
    const overlap = optTokens.filter((t) => dataTokens.has(t)).length;
    if (overlap > bestOverlap) {
      bestOverlap = overlap;
      bestOpt = opt;
    }
  }
  if (bestOverlap > 0) {
    return { question: questionLabel, answer: bestOpt, method: "Semantic Match", confidence: 0.7 };
  }
  return { question: questionLabel, answer: "", method: "Not Found", confidence: 0 };
}

function codeOnlyPickOptions(
  questionLabel: string,
  options: string[],
  profileData: Record<string, string>
): MatchResult {
  const relevantData = resolveRelevantData(questionLabel, profileData);
  if (!relevantData) {
    return { question: questionLabel, answer: "", method: "Not Found", confidence: 0 };
  }
  const normalizedData = relevantData.toLowerCase();
  const dataTokens = new Set(normalizedData.split(/[\s,>|;]+/).filter(Boolean));
  const selected: string[] = [];
  for (const opt of options) {
    const normalizedOpt = opt.toLowerCase().trim();
    if (normalizedData.includes(normalizedOpt) || normalizedOpt.includes(normalizedData)) {
      selected.push(opt);
      continue;
    }
    const optTokens = normalizedOpt.split(/[\s,>|;]+/).filter(Boolean);
    const overlap = optTokens.filter((t) => dataTokens.has(t)).length;
    if (overlap > 0 && overlap >= optTokens.length * 0.5) {
      selected.push(opt);
    }
  }
  if (selected.length > 0) {
    return { question: questionLabel, answer: selected.join(", "), method: "Semantic Match", confidence: 0.75 };
  }
  return { question: questionLabel, answer: "", method: "Not Found", confidence: 0 };
}

// ---------------------------------------------------------------------------
// Legacy per-question matcher (used by pickBestOption etc.)
// ---------------------------------------------------------------------------

export async function matchQuestionToData(
  questionLabel: string,
  profile: Profile,
  mappings: Mappings
): Promise<MatchResult> {
  // Step 1: Try AI first
  const aiResult = await geminiMatch(questionLabel, profile);
  if (aiResult.answer && aiResult.method === "Gemini AI") return aiResult;

  // Step 2: Fallback to code (learned → fuzzy → semantic)
  const profileData = flattenProfile(profile);

  const learnedResult = checkLearnedMappings(questionLabel, mappings, profileData);
  if (learnedResult) return learnedResult;

  const fuseResult = fuzzyMatch(questionLabel, profileData);
  if (fuseResult) return fuseResult;

  const semResult = semanticMatch(questionLabel, profileData);
  if (semResult) return semResult;

  return aiResult;
}

export { flattenProfile };
