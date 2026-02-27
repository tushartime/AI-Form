# AI Form Filler

A Next.js application that automates filling Google Forms using Playwright, Fuse.js, and the Google Gemini SDK. Upload your profile once, and let AI fill job application forms for you—with smart matching, multi-page support, and the ability to learn from your answers.

![AI Form Filler](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![Playwright](https://img.shields.io/badge/Playwright-Automation-green?logo=playwright)
![Gemini AI](https://img.shields.io/badge/Gemini-AI-blue?logo=google)

## Features

- **Hybrid matching logic** — AI first, then fuzzy/semantic code fallback
- **Profile & Knowledge Base** — Store personal info, skills, experience, and custom fields
- **Batch AI processing** — Scrapes all questions, sends to Gemini, fills in one pass
- **Radio, checkbox & dropdown** — Intelligently selects options from your data
- **Multi-page forms** — Automatically navigates Next → Submit (submit is manual)
- **Teach Me** — Provide missing data; it’s saved and used for future forms
- **Resume PDF upload** — Auto-attach when forms ask for CV/resume
- **Short links** — Supports both `forms.gle/...` and full `docs.google.com/forms` URLs

## Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/YOUR_USERNAME/ai-form-filler.git
cd ai-form-filler
npm install
npx playwright install chromium
```

### 2. Setup Data

```bash
npm run setup
```

Creates `data/profile.json` and `data/mappings.json` from examples if they don't exist. Edit them in the Profile tab.

### 3. Environment

Create `.env.local` in the project root:

```env
GEMINI_API_KEY=your_gemini_api_key_here
```

Get a free API key from [Google AI Studio](https://aistudio.google.com/apikey).

### 4. Run

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### 5. Setup Profile

1. Go to the **Profile** tab.
2. Edit personal info (name, email, college, etc.).
3. Update the Knowledge Base (skills, experience, internships, projects).
4. Upload your resume PDF (optional).
5. Click **Save Profile**.

### 6. Fill a Form

1. Switch to the **Form Filler** tab.
2. Paste a Google Form URL (e.g. `https://forms.gle/...` or full `docs.google.com/forms` URL).
3. Click **Magic Fill**.
4. Review the filled form in the opened browser.
5. Click **Submit** yourself when ready.

## Project Structure

```
├── data/
│   ├── profile.json       # Your profile & knowledge base
│   └── mappings.json      # Learned question→data mappings
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── fill-form/    # Form filling endpoint
│   │   │   ├── learn/        # Save user-provided answers
│   │   │   ├── profile/      # GET/PUT profile
│   │   │   ├── mappings/     # GET/PUT mappings
│   │   │   └── upload-resume/ # Resume PDF upload
│   │   └── page.tsx
│   ├── components/
│   │   ├── ProfileTab.tsx
│   │   ├── FormFillerTab.tsx
│   │   └── LogsSection.tsx
│   └── lib/
│       ├── matcher.ts       # AI + Fuse.js + semantic matching
│       ├── form-filler.ts   # Playwright automation
│       └── types.ts
└── README.md
```

## Matching Logic

1. **Scrape** — Collects all questions and options from the form.
2. **Batch AI** — Sends questions + profile to Gemini for answers.
3. **Code fallback** — For AI misses: learned mappings → Fuse.js fuzzy → semantic keywords.
4. **Ask user** — Unfilled fields appear in **Teach Me** with optional option buttons.

## Teach Me

When the bot can’t answer a question:

- Text fields: type your answer.
- Radio/dropdown: pick an option or type a custom value.
- Answers are saved to your profile and reused in future fills.

## Tech Stack

- **Next.js 16** (App Router)
- **Playwright** — Browser automation
- **Fuse.js** — Fuzzy search
- **Google Gemini 1.5 Flash** — AI answers
- **Tailwind CSS** — Dark-mode UI

## Scripts

| Command        | Description              |
|----------------|--------------------------|
| `npm run dev`  | Start dev server         |
| `npm run build`| Production build         |
| `npm run start`| Start production server  |

## Contributing

Pull requests welcome. Open an issue for bugs or feature requests.

## License

MIT
