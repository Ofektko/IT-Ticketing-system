// Shows a page of the (Hebrew, right-to-left) app in English, left-to-right, for README screenshots.
// Works only inside the screenshot browser: it rewrites the text of the loaded page, using english.json.
// The app has no English version and nothing here is part of the build.
import { readFileSync } from "node:fs";

const { _, ...DICTIONARY } = JSON.parse(readFileSync(new URL("./english.json", import.meta.url), "utf8"));

// The few physical left/right classes in the app, mirrored for left-to-right.
const LTR_CSS = `
  html[dir=ltr] thead.text-right { text-align: left }
  html[dir=ltr] .text-left { text-align: right }
  html[dir=ltr] .card > .absolute.right-0 { right: auto; left: 0 }
  html[dir=ltr] .card > .absolute.left-3 { left: auto; right: 0.75rem; transform: scaleX(-1) }
  html[dir=ltr] tr[data-tone=critical-breached] { box-shadow: inset 6px 0 0 var(--color-red-900) }
  html[dir=ltr] tr[data-tone=critical] { box-shadow: inset 4px 0 0 var(--color-red-500) }
  html[dir=ltr] tr[data-tone=breached] { box-shadow: inset 4px 0 0 var(--color-orange-400) }
`;

/** Runs in the page: translates it now, and again whenever the page updates itself. */
function translatePage(dictionary) {
  const HEBREW = "[\\u0590-\\u05FF]";
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Whole phrases only, longest first, in a single pass.
  const phrases = Object.keys(dictionary).sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(?<!${HEBREW})(?:${phrases.map(escape).join("|")})(?!${HEBREW})`, "g");
  const english = (s) => s.replace(/\s+/g, " ").replace(pattern, (m) => dictionary[m]);
  const hebrew = new RegExp(HEBREW);
  const ATTRIBUTES = ["placeholder", "title", "aria-label"];

  const run = () => {
    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";
    const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const node = texts.currentNode;
      if (hebrew.test(node.data) && !node.parentElement.closest("script, style")) node.data = english(node.data);
    }
    for (const attribute of ATTRIBUTES) {
      for (const el of document.querySelectorAll(`[${attribute}]`)) {
        const value = el.getAttribute(attribute);
        if (hebrew.test(value)) el.setAttribute(attribute, english(value));
      }
    }
  };
  run();
  new MutationObserver(run).observe(document.body, { subtree: true, childList: true, characterData: true });
}

/** Hebrew text that is still on the page (a phrase missing from english.json). Hidden dialogs don't count. */
function hebrewLeft() {
  const hebrew = /[\u0590-\u05FF]/;
  const left = new Set();
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const node = texts.currentNode;
    if (hebrew.test(node.data) && !node.parentElement.closest("script, style, dialog:not([open])")) left.add(node.data.trim());
  }
  for (const el of document.querySelectorAll("[placeholder]")) if (hebrew.test(el.placeholder)) left.add(el.placeholder);
  for (const el of document.querySelectorAll("input, textarea")) if (hebrew.test(el.value)) left.add(el.value);
  return [...left];
}

/** Call after the page has loaded (and React has hydrated), right before a screenshot. */
export async function toEnglish(page) {
  // A constructed style sheet, because the app's Content-Security-Policy blocks injected <style> tags.
  await page.evaluate((css) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }, LTR_CSS);
  await page.evaluate(translatePage, DICTIONARY);
  await assertEnglish(page);
  await page.evaluate(() => document.fonts.ready);
}

/** Stops the run instead of publishing a half-translated screenshot. */
export async function assertEnglish(page) {
  const left = await page.evaluate(hebrewLeft);
  if (left.length) throw new Error(`Not translated on ${new URL(page.url()).pathname}. Add to english.json:\n${left.join("\n")}`);
}
