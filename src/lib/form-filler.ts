import { chromium, type Browser, type Page } from "playwright";
import path from "path";
import fs from "fs/promises";
import { batchGeminiAnswer, resolveWithCode, pickBestOption, pickBestOptions } from "./matcher";
import type { Profile, Mappings, FillLog } from "./types";

interface QuestionElement {
  label: string;
  type: "text" | "textarea" | "radio" | "checkbox" | "dropdown" | "file";
  options: string[];
  index: number;
}

async function scrapeQuestions(page: Page): Promise<QuestionElement[]> {
  return page.evaluate(() => {
    const questions: QuestionElement[] = [];
    const listItems = document.querySelectorAll(
      'div[role="listitem"], div[jsname="W8S7qc"], [data-params*="0"]'
    );

    listItems.forEach((item, index) => {
      const labelEl =
        item.querySelector('div[role="heading"]') ||
        item.querySelector("span[class*='M7eMe']") ||
        item.querySelector("[data-params]") ||
        item.querySelector(".freebirdFormviewerItemsItemItemTitle");

      const label = labelEl?.textContent?.trim() || "";
      if (!label || label.length < 2) return;

      let type: "text" | "textarea" | "radio" | "checkbox" | "dropdown" | "file" = "text";
      const options: string[] = [];

      if (item.querySelector('input[type="file"]')) {
        type = "file";
      } else if (item.querySelector("textarea")) {
        type = "textarea";
      } else if (item.querySelector('div[role="radio"]') || item.querySelector(".appsMaterialWizToggleRadiogroupOffRadio")) {
        type = "radio";
        const radios = item.querySelectorAll('div[role="radio"], .appsMaterialWizToggleRadiogroupOffRadio, [data-value]');
        radios.forEach((opt) => {
          const container = opt.closest("label") || opt.parentElement;
          const text = (container?.textContent || opt.textContent || "").trim();
          if (text && text.length > 0 && !options.includes(text)) options.push(text);
        });
        if (options.length === 0) {
          item.querySelectorAll('div[role="radio"] span, .appsMaterialWizToggleRadiogroupOffRadio + span').forEach((el) => {
            const t = el.textContent?.trim();
            if (t && !options.includes(t)) options.push(t);
          });
        }
      } else if (item.querySelector('div[role="checkbox"]') || item.querySelector(".appsMaterialWizToggleCheckboxBox")) {
        type = "checkbox";
        const cbs = item.querySelectorAll('div[role="checkbox"], .appsMaterialWizToggleCheckboxBox');
        cbs.forEach((opt) => {
          const container = opt.closest("label") || opt.parentElement;
          const text = (container?.textContent || opt.textContent || "").trim();
          if (text && !options.includes(text)) options.push(text);
        });
      } else if (item.querySelector('div[role="listbox"]') || item.querySelector("[role=button][aria-haspopup=listbox]")) {
        type = "dropdown";
        item.querySelectorAll('div[role="option"], div[data-value]').forEach((opt) => {
          const text = opt.textContent?.trim();
          if (text && text !== "Choose" && !options.includes(text)) options.push(text);
        });
      }

      questions.push({ label, type, options, index });
    });

    return questions;
  }) as Promise<QuestionElement[]>;
}

async function scrapeDropdownOptions(page: Page, item: Awaited<ReturnType<Page["$"]>>): Promise<string[]> {
  if (!item) return [];
  const listbox = await item.$('div[role="listbox"]');
  if (!listbox) return [];

  await listbox.click();
  await page.waitForTimeout(500);

  const options = await page.$$eval(
    'div[role="option"], div[role="presentation"] div[data-value]',
    (els) =>
      els
        .map((el) => el.textContent?.trim() || "")
        .filter((t) => t && t !== "Choose" && t !== "")
  );

  await page.keyboard.press("Escape");
  await page.waitForTimeout(200);

  return options;
}

async function fillField(
  page: Page,
  question: QuestionElement,
  answer: string,
  profile: Profile,
  mappings: Mappings
): Promise<{ filled: boolean; finalAnswer: string; method: FillLog["method"]; confidence: number }> {
  const fail = { filled: false, finalAnswer: "(failed to fill)", method: "Not Found" as const, confidence: 0 };

  try {
    const listItems = await page.$$('div[role="listitem"], div[jsname="W8S7qc"]');
    const item = listItems[question.index];
    if (!item) return fail;

    // --- TEXT / TEXTAREA ---
    if (question.type === "textarea") {
      const textarea = await item.$("textarea");
      if (textarea) {
        await textarea.click();
        await textarea.fill(answer);
        return { filled: true, finalAnswer: answer, method: "Exact Match", confidence: 1 };
      }
    }

    if (question.type === "text") {
      const input = await item.$('input[type="text"], input[type="email"], input[type="url"], input[type="number"], input:not([type])');
      if (input) {
        await input.click();
        await input.fill(answer);
        return { filled: true, finalAnswer: answer, method: "Exact Match", confidence: 1 };
      }
    }

    // --- RADIO (single select / "Choose one") ---
    if (question.type === "radio") {
      let opts = question.options;
      if (opts.length === 0) {
        opts = await item.evaluate((el) => {
          const out: string[] = [];
          el.querySelectorAll('div[role="radio"], .appsMaterialWizToggleRadiogroupOffRadio').forEach((opt) => {
            const label = opt.closest("label");
            const text = (label?.textContent || opt.textContent || "").trim();
            if (text && !out.includes(text)) out.push(text);
          });
          return out;
        }) as string[];
      }

      const answerToUse = answer.trim() || (await pickBestOption(question.label, opts, profile, mappings)).answer;
      if (answerToUse && opts.length > 0) {
        const clicked = await item.evaluate((el, ans) => {
          const lower = ans.toLowerCase();
          const radios = el.querySelectorAll('div[role="radio"], .appsMaterialWizToggleRadiogroupOffRadio');
          for (const r of radios) {
            const label = r.closest("label");
            const text = (label?.textContent || r.textContent || "").trim().toLowerCase();
            if (text === lower || text.includes(lower) || lower.includes(text)) {
              (label || r as HTMLElement).click();
              return true;
            }
          }
          return false;
        }, answerToUse);
        if (clicked) return { filled: true, finalAnswer: answerToUse, method: "Exact Match", confidence: 1 };
      }
      return { ...fail, finalAnswer: opts.length > 0 ? `(no matching option in: ${opts.join(", ")})` : "(options not found)" };
    }

    // --- CHECKBOX (multi select) ---
    if (question.type === "checkbox") {
      let opts = question.options;
      if (opts.length === 0) {
        const cbEls = await item.$$('div[role="checkbox"]');
        for (const el of cbEls) {
          const t = await el.textContent();
          if (t?.trim()) opts.push(t.trim());
        }
      }

      const answerToUse = answer.trim() || (await pickBestOptions(question.label, opts, profile, mappings)).answer;
      if (answerToUse && opts.length > 0) {
        const selected = answerToUse.split(",").map((s) => s.trim().toLowerCase());
        const cbEls = await item.$$('div[role="checkbox"]');
        let clicked = 0;
        for (const el of cbEls) {
          const elText = (await el.textContent())?.trim() || "";
          if (selected.includes(elText.toLowerCase())) {
            await el.click();
            clicked++;
          }
        }
        if (clicked > 0) {
          return { filled: true, finalAnswer: answerToUse, method: "Exact Match", confidence: 0.85 };
        }
      }
      return { ...fail, finalAnswer: `(no matching options in: ${opts.join(", ")})` };
    }

    // --- DROPDOWN ("Choose one" list) ---
    if (question.type === "dropdown") {
      let opts = question.options;
      const trigger = await item.$('div[role="listbox"], [role="button"][aria-haspopup="listbox"], [aria-expanded]');
      if (opts.length === 0 && trigger) {
        opts = await scrapeDropdownOptions(page, item);
      }

      const answerToUse = answer.trim() || (opts.length > 0 ? (await pickBestOption(question.label, opts, profile, mappings)).answer : "");
      if (answerToUse) {
        const lb = await item.$('div[role="listbox"], [role="button"][aria-haspopup="listbox"]');
        if (lb) {
          await lb.click();
          await page.waitForTimeout(500);

          const optionEls = await page.$$('div[role="option"], div[role="presentation"] [data-value]');
          for (const optEl of optionEls) {
            const optText = (await optEl.textContent())?.trim() || "";
            const norm = optText.toLowerCase();
            const normAns = answerToUse.toLowerCase();
            if (optText === answerToUse || norm === normAns || norm.includes(normAns) || normAns.includes(norm)) {
              await optEl.click();
              await page.waitForTimeout(200);
              return { filled: true, finalAnswer: answerToUse, method: "Exact Match", confidence: 1 };
            }
          }
          await page.keyboard.press("Escape");
          await page.waitForTimeout(150);
        }
      }
      return { ...fail, finalAnswer: opts.length > 0 ? `(no matching option in: ${opts.join(", ")})` : "(options not found)" };
    }

    // --- FILE UPLOAD (resume / CV) ---
    if (question.type === "file") {
      const fileInput = await item.$('input[type="file"]');
      if (fileInput) {
        const resumePath = path.join(process.cwd(), "data", "resume.pdf");
        try {
          await fs.access(resumePath);
          await fileInput.setInputFiles(resumePath);
          return { filled: true, finalAnswer: "resume.pdf uploaded", method: "Exact Match", confidence: 1 };
        } catch {
          // resume not uploaded
        }
      }
    }

    // --- FALLBACK: try any input ---
    const fallbackInput = await item.$("input, textarea");
    if (fallbackInput && question.type !== "file") {
      await fallbackInput.click();
      await fallbackInput.fill(answer);
      return { filled: true, finalAnswer: answer, method: "Exact Match", confidence: 0.5 };
    }

    return fail;
  } catch (error) {
    console.error(`Error filling field "${question.label}":`, error);
    return fail;
  }
}

async function fillPageQuestions(
  page: Page,
  profile: Profile,
  mappings: Mappings,
  logs: FillLog[],
  userProvidedEntries?: Map<string, string>,
  onLog?: (log: FillLog) => void
): Promise<void> {
  // Step 1: Scrape all questions (with options) first
  const questions = await scrapeQuestions(page);

  // Step 2: Batch AI — send all questions + options to AI
  const aiAnswers = await batchGeminiAnswer(
    questions.map((q) => ({ label: q.label, type: q.type, options: q.options })),
    profile
  );

  // Step 3: For each question — use AI answer, else code fallback, else ask user
  for (const question of questions) {
    const userAnswer = userProvidedEntries?.get(question.label);

    if (userAnswer !== undefined && userAnswer.trim()) {
      const result = await fillField(page, question, userAnswer, profile, mappings);
      const log: FillLog = {
        question: question.label,
        answer: userAnswer,
        method: "Exact Match",
        confidence: 1.0,
        timestamp: new Date().toISOString(),
      };
      logs.push(log);
      onLog?.(log);
      continue;
    }

    let answer = "";
    let method: FillLog["method"] = "Not Found";
    let confidence = 0;

    if (question.type === "file") {
      const result = await fillField(page, question, "", profile, mappings);
      answer = result.filled ? "resume.pdf uploaded" : "(upload resume in Profile tab)";
      method = result.filled ? "Exact Match" : "Not Found";
      confidence = result.filled ? 1 : 0;
    } else {
      const aiAnswer = aiAnswers[question.label]?.trim();
      const hasValidAi = aiAnswer && aiAnswer !== "NO_MATCH";

      if (hasValidAi) {
        answer = aiAnswer;
        method = "Gemini AI";
        confidence = 0.85;
      } else {
        const codeResult = resolveWithCode(
          question.label,
          question.type,
          question.options,
          profile,
          mappings
        );
        if (codeResult.answer && codeResult.method !== "Not Found") {
          answer = codeResult.answer;
          method = codeResult.method;
          confidence = codeResult.confidence;
        }
      }

      if (answer) {
        const result = await fillField(page, question, answer, profile, mappings);
        if (!result.filled) {
          method = "Not Found";
          answer = "(failed to fill)";
          confidence = 0;
        }
      } else {
        answer = "(ask user)";
      }
    }

    let opts = question.options;
    if ((question.type === "radio" || question.type === "dropdown") && opts.length === 0) {
      opts = await page.evaluate((idx) => {
        const items = document.querySelectorAll('div[role="listitem"], div[jsname="W8S7qc"]');
        const item = items[idx];
        if (!item) return [];
        const out: string[] = [];
        item.querySelectorAll('div[role="radio"], .appsMaterialWizToggleRadiogroupOffRadio').forEach((r) => {
          const t = (r.closest("label")?.textContent || r.textContent || "").trim();
          if (t && !out.includes(t)) out.push(t);
        });
        item.querySelectorAll('div[role="option"], div[data-value]').forEach((o) => {
          const t = (o as HTMLElement).textContent?.trim();
          if (t && t !== "Choose" && !out.includes(t)) out.push(t);
        });
        return out;
      }, question.index) as string[];
    }

    const log: FillLog = {
      question: question.label,
      answer,
      method,
      confidence,
      timestamp: new Date().toISOString(),
      options: opts.length > 0 ? opts : undefined,
      questionType: question.type,
    };
    logs.push(log);
    onLog?.(log);
  }
}

async function clickNextOrSubmit(page: Page): Promise<"next" | "submit" | "none"> {
  try {
    const submit = page.getByRole("button", { name: /submit/i }).first();
    const next = page.getByRole("button", { name: /next/i }).first();

    // Do NOT auto-submit — stop at Submit and let user review and submit manually
    if (await submit.isVisible().catch(() => false)) {
      return "submit";
    }
    if (await next.isVisible().catch(() => false)) {
      await next.click();
      await page.waitForTimeout(1500);
      return "next";
    }

    const submitText = page.locator('div[role="button"]:has-text("Submit"), span:has-text("Submit")').first();
    const nextText = page.locator('div[role="button"]:has-text("Next"), span:has-text("Next")').first();
    if (await submitText.isVisible().catch(() => false)) {
      return "submit";
    }
    if (await nextText.isVisible().catch(() => false)) {
      await nextText.click();
      await page.waitForTimeout(1500);
      return "next";
    }
  } catch {
    // fallback
  }
  return "none";
}

export async function automateFormFilling(
  formUrl: string,
  profile: Profile,
  mappings: Mappings,
  onLog?: (log: FillLog) => void,
  userProvidedEntries?: { question: string; answer: string }[]
): Promise<{ logs: FillLog[]; browser: Browser }> {
  const logs: FillLog[] = [];
  const entriesMap = userProvidedEntries
    ? new Map(userProvidedEntries.map((e) => [e.question, e.answer]))
    : undefined;

  const browser = await chromium.launch({
    headless: false,
    args: ["--start-maximized"],
  });

  const context = await browser.newContext({ viewport: null });
  const page = await context.newPage();

  await page.goto(formUrl, { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);

  let pageNum = 1;
  let done = false;

  while (!done) {
    await fillPageQuestions(page, profile, mappings, logs, entriesMap, onLog);
    const action = await clickNextOrSubmit(page);

    if (action === "submit") {
      done = true;
    } else if (action === "next") {
      pageNum++;
    } else {
      done = true;
    }
  }

  return { logs, browser };
}
