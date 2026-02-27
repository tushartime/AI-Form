export interface PersonalInfo {
  name: string;
  college_name: string;
  cgpa: string;
  official_email: string;
  personal_email: string;
  phone: string;
  admission_number: string;
  college_roll_no: string;
  github: string;
  linkedin: string;
  current_place: string;
  place_preference: string;
  [key: string]: string;
}

export interface KnowledgeBase {
  skills: string[];
  experience: string;
  internships: string;
  education: string;
  projects: string;
  [key: string]: string | string[];
}

export interface Profile {
  personal: PersonalInfo;
  knowledge_base: KnowledgeBase;
}

export interface Mappings {
  learned_mappings: Record<string, string>;
}

export type MatchMethod = "Exact Match" | "Semantic Match" | "Gemini AI" | "Not Found";

export interface MatchResult {
  question: string;
  answer: string;
  method: MatchMethod;
  confidence: number;
}

export interface FillLog {
  question: string;
  answer: string;
  method: MatchMethod;
  confidence: number;
  timestamp: string;
  options?: string[];
  questionType?: "text" | "textarea" | "radio" | "checkbox" | "dropdown" | "file";
}

export interface FormFillerResponse {
  success: boolean;
  logs: FillLog[];
  error?: string;
}
