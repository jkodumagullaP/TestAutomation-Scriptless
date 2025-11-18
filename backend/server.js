// ---------------- NexaFlow V10 Backend ----------------
// Clean ES Module server using Node 18+
// ------------------------------------------------------

import express from "express";
import cors from "cors";
import { v4 as uuidv4 } from "uuid";
import { chromium } from "playwright";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

// ----------------- DIR SETUP -----------------
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 4000;

// Screenshots folder
const screenshotsDir = path.join(__dirname, "screenshots");
if (!fs.existsSync(screenshotsDir)) {
  fs.mkdirSync(screenshotsDir, { recursive: true });
}

// Serve screenshots + JSON
app.use(cors());
app.use(express.json());
app.use("/screenshots", express.static(screenshotsDir));

// ----------------- FRONTEND -----------------
const frontendDir = path.join(__dirname, "../frontend");
app.use(express.static(frontendDir));

// ----------------- DATA STORES -----------------
const activities = [];
const flows = [];
const dataSets = [];
const manualTests = [];
const runs = [];
const scrapedPages = [];
const discoverSessions = new Map();

// Tosca-like
const requirements = [];
const executionLists = [];
const templates = [];
const defectsStore = [];

const findById = (arr, id) => arr.find((x) => x.id === id);
const newId = (prefix = "") => prefix + uuidv4();

// ==============================================================
//                     ACTIVITIES
// ==============================================================
app.get("/api/activities", (req, res) => res.json(activities));

app.post("/api/activities", (req, res) => {
  const b = req.body || {};
  const obj = {
    id: uuidv4(),
    name: b.name || "New Activity",
    app: b.app || "Generic-WebApp",
    baseUrl: b.baseUrl || "",
    description: b.description || "",
    locators: b.locators || [],
    actions: b.actions || [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  activities.push(obj);
  res.status(201).json(obj);
});

app.put("/api/activities/:id", (req, res) => {
  const obj = findById(activities, req.params.id);
  if (!obj) return res.status(404).json({ message: "Activity not found" });
  const b = req.body || {};
  Object.assign(obj, b, { updatedAt: new Date().toISOString() });
  res.json(obj);
});

// ==============================================================
//                         DATASETS
// ==============================================================
app.get("/api/datasets", (req, res) => res.json(dataSets));

app.post("/api/datasets", (req, res) => {
  const b = req.body || {};
  const obj = {
    id: uuidv4(),
    name: b.name || "New Dataset",
    description: b.description || "",
    rows: b.rows || [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  dataSets.push(obj);
  res.status(201).json(obj);
});

app.put("/api/datasets/:id", (req, res) => {
  const obj = findById(dataSets, req.params.id);
  if (!obj) return res.status(404).json({ message: "Dataset not found" });
  const b = req.body || {};
  Object.assign(obj, b, { updatedAt: new Date().toISOString() });
  res.json(obj);
});

// ==============================================================
//                      BUSINESS FLOWS
// ==============================================================
app.get("/api/flows", (req, res) => res.json(flows));

app.post("/api/flows", (req, res) => {
  const b = req.body || {};
  const obj = {
    id: uuidv4(),
    name: b.name || "New Business Flow",
    description: b.description || "",
    tags: b.tags || [],
    steps: b.steps || [],
    dataSetId: b.dataSetId || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  flows.push(obj);
  res.status(201).json(obj);
});

app.put("/api/flows/:id", (req, res) => {
  const obj = findById(flows, req.params.id);
  if (!obj) return res.status(404).json({ message: "Flow not found" });
  const b = req.body || {};
  Object.assign(obj, b, { updatedAt: new Date().toISOString() });
  res.json(obj);
});

// ==============================================================
//                     MANUAL TEST CASES
// ==============================================================
app.get("/api/manualtests", (req, res) => res.json(manualTests));

app.post("/api/manualtests", (req, res) => {
  const b = req.body || {};
  const obj = {
    id: uuidv4(),
    name: b.name || "New Manual Test",
    flowId: b.flowId || null,
    dataSetId: b.dataSetId || null,
    tags: b.tags || [],
    risk: b.risk || "Medium",
    automationPotential: b.automationPotential || "High",
    description: b.description || "",
    steps: b.steps || [],
    status: "Not Run",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  manualTests.push(obj);
  res.status(201).json(obj);
});

app.put("/api/manualtests/:id", (req, res) => {
  const obj = findById(manualTests, req.params.id);
  if (!obj) return res.status(404).json({ message: "Manual test not found" });
  const b = req.body || {};
  Object.assign(obj, b, { updatedAt: new Date().toISOString() });
  res.json(obj);
});

// ==============================================================
//                       AI HINTS
// ==============================================================
app.post("/api/ai/activity-hints", (req, res) => {
  const b = req.body || {};
  res.json({
    suggestedName: b.name || "Login Activity",
    suggestedLocators: [
      { name: "username", selector: "input[name='username']", type: "input" },
      { name: "password", selector: "input[type='password']", type: "input" },
      { name: "submit", selector: "button[type='submit']", type: "button" }
    ],
    suggestedSteps: [
      { type: "fill", target: "username", dataKey: "username" },
      { type: "fill", target: "password", dataKey: "password" },
      { type: "click", target: "submit" }
    ]
  });
});

app.post("/api/ai/flow-hints", (req, res) => {
  const tags = req.body.tags || [];
  res.json({
    suggestedName: "Flow – " + (tags.join(" / ") || "Unnamed"),
    suggestedDescription: "Generated based on tags: " + tags.join(", "),
    suggestedSteps: [{ activityId: "", action: "default" }]
  });
});

// ==============================================================
//                     SCRAPER / SMART DISCOVER
// ==============================================================

async function scrapeCurrentPage(page) {
  return await page.evaluate(() => {
    function cleanLabel(x) {
      return (x || "").replace(/\s+/g, " ").trim();
    }

    function getMatLabel(el) {
      if (!el) return "";

      const opt = el.querySelector?.(".mat-option-text");
      if (opt) return cleanLabel(opt.innerText);

      const form = el.closest?.("mat-form-field");
      if (form) {
        const lbl = form.querySelector("mat-label");
        if (lbl) return cleanLabel(lbl.innerText);
      }

      const sel = el.querySelector?.(".mat-select-value-text");
      if (sel) return cleanLabel(sel.innerText);

      return cleanLabel(
        el.getAttribute("placeholder") ||
        el.getAttribute("aria-label") ||
        el.innerText
      );
    }

    function detectLabel(el, idx) {
      const form = el.closest?.("mat-form-field");
      if (form) {
        const lbl = form.querySelector("mat-label");
        if (lbl) return cleanLabel(lbl.innerText);
      }
      return cleanLabel(
        el.innerText ||
        el.getAttribute("placeholder") ||
        el.getAttribute("aria-label") ||
        el.getAttribute("name") ||
        el.id ||
        `Element ${idx + 1}`
      );
    }

    function buildXPath(el) {
      if (!el) return "";
      const tag = el.tagName.toLowerCase();

      if (tag === "mat-select") {
        const lbl = getMatLabel(el);
        return `//mat-select[contains(., '${lbl}')]`;
      }
      if (tag === "mat-option") {
        const lbl = getMatLabel(el);
        return `//mat-option[.='${lbl}']`;
      }

      if (el.id) return `//*[@id='${el.id}']`;
      if (el.name) return `//*[@name='${el.name}']`;
      if (el.classList.length > 0)
        return `//${tag}[contains(@class,'${el.classList[0]}')]`;

      if (el === document.body) return "/html/body";

      let index = 1;
      const siblings = el.parentNode.children;
      for (let i = 0; i < siblings.length; i++) {
        if (siblings[i] === el) break;
        if (siblings[i].tagName === el.tagName) index++;
      }

      return buildXPath(el.parentNode) + `/${tag}[${index}]`;
    }

    function cssSel(el) {
      if (el.id) return `#${el.id}`;
      const tag = el.tagName.toLowerCase();
      const cls = Array.from(el.classList);
      if (cls.length) return `${tag}.${cls.join(".")}`;
      const nm = el.getAttribute("name");
      if (nm) return `${tag}[name='${nm}']`;
      return tag;
    }

    function isVisible(el) {
      const st = window.getComputedStyle(el);
      return (
        !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length) &&
        st.visibility !== "hidden" &&
        st.display !== "none"
      );
    }

    const nodes = Array.from(
      document.querySelectorAll(`
        input, select, textarea,
        button,
        mat-select, mat-option,
        mat-checkbox, mat-radio-button
      `)
    ).filter((x) => isVisible(x));

    return nodes.map((el, idx) => {
      const tag = el.tagName.toLowerCase();
      const logicalName = getMatLabel(el) || detectLabel(el, idx);
      const type =
        ["input", "textarea"].includes(tag) ? "input" :
        tag === "button" ? "button" :
        ["select", "mat-select"].includes(tag) ? "select" :
        ["mat-checkbox", "mat-radio-button"].includes(tag) ? "checkbox" :
        "other";

      return {
        id: idx + 1,
        elementName: logicalName,
        selector: buildXPath(el),
        cssSelector: cssSel(el),
        type
      };
    });
  });
}

async function scrapeUrl(url) {
  const browser = await chromium.launch({ headless: false });
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded" });
  const data = await scrapeCurrentPage(page);
  await browser.close();
  return data;
}

// Smart Discover – start
app.post("/api/scrape/start", async (req, res) => {
  try {
    const browser = await chromium.launch({ headless: false });
    const page = await browser.newPage();

    if (req.body.url) {
      await page.goto(req.body.url, { waitUntil: "domcontentloaded" });
    }

    const sessionId = uuidv4();
    discoverSessions.set(sessionId, { browser, page });

    res.json({
      sessionId,
      message: "Browser launched. Navigate manually, then call Capture."
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Capture
app.post("/api/scrape/capture", async (req, res) => {
  const sess = discoverSessions.get(req.body.sessionId);
  if (!sess) return res.status(400).json({ message: "Invalid session" });

  try {
    const elements = await scrapeCurrentPage(sess.page);
    const obj = {
      id: uuidv4(),
      name: req.body.name || "Discovered Page",
      url: sess.page.url(),
      elements
    };
    scrapedPages.push(obj);
    res.status(201).json(obj);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// End session
app.post("/api/scrape/end", async (req, res) => {
  const sess = discoverSessions.get(req.body.sessionId);
  if (!sess) return res.json({ ok: true });

  try {
    await sess.browser.close();
  } catch (_) {}

  discoverSessions.delete(req.body.sessionId);
  res.json({ ok: true });
});

// List pages
app.get("/api/scrape", (req, res) => {
  res.json(
    scrapedPages.map((p) => ({
      id: p.id,
      name: p.name,
      url: p.url,
      count: p.elements.length
    }))
  );
});

// Single page
app.get("/api/scrape/:id", (req, res) => {
  const obj = findById(scrapedPages, req.params.id);
  if (!obj) return res.status(404).json({ message: "Not found" });
  res.json(obj);
});

// Legacy
app.post("/api/scrape", async (req, res) => {
  if (!req.body.url) return res.status(400).json({ message: "url required" });

  try {
    const elements = await scrapeUrl(req.body.url);
    const obj = {
      id: uuidv4(),
      name: req.body.name || req.body.url,
      url: req.body.url,
      elements
    };
    scrapedPages.push(obj);
    res.status(201).json(obj);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// ==============================================================
//                     RUN EXECUTION + REPORT
// ==============================================================
app.get("/api/runs", (req, res) => {
  res.json(
    [...runs].sort(
      (a, b) => new Date(b.startedAt) - new Date(a.startedAt)
    )
  );
});

app.get("/api/runs/:id", (req, res) => {
  const obj = findById(runs, req.params.id);
  if (!obj) return res.status(404).json({ message: "Run not found" });
  res.json(obj);
});

// Run Flow
app.post("/api/runs", async (req, res) => {
  const { flowId, dataRowId } = req.body;
  const flow = findById(flows, flowId);
  if (!flow) return res.status(400).json({ message: "Invalid flowId" });

  const ds = flow.dataSetId ? findById(dataSets, flow.dataSetId) : null;
  const row = ds?.rows?.find((r) => r.rowId === dataRowId)?.values || {};

  const run = {
    id: uuidv4(),
    flowId,
    dataRowId: dataRowId || null,
    status: "QUEUED",
    startedAt: new Date().toISOString(),
    finishedAt: null,
    stepsLog: []
  };

  runs.push(run);
  res.status(201).json(run);

  // async runner
  (async () => {
    run.status = "RUNNING";

    let browser = null;

    try {
      browser = await chromium.launch({ headless: false });
      const page = await browser.newPage();

      for (let i = 0; i < flow.steps.length; i++) {
        const step = flow.steps[i];
        const act = findById(activities, step.activityId);

        if (!act) {
          run.stepsLog.push({ index: i, status: "FAILED", message: "Activity not found" });
          run.status = "FAILED";
          continue;
        }

        if (act.baseUrl) {
          await page.goto(act.baseUrl, { waitUntil: "domcontentloaded" });
        }

        const action =
          act.actions.find((a) => a.name === step.action) ||
          act.actions[0];

        if (!action) {
          run.stepsLog.push({ index: i, status: "FAILED", message: "Action undefined" });
          run.status = "FAILED";
          continue;
        }

        for (const s of action.steps) {
          const loc = act.locators.find((x) => x.name === s.target);
          if (!loc) {
            run.stepsLog.push({ index: i, status: "FAILED", message: "Locator missing" });
            run.status = "FAILED";
            continue;
          }

          const selector = loc.selector;
          const isXPath = selector.startsWith("/") || selector.startsWith("xpath=");
          const locator = isXPath
            ? page.locator("xpath=" + selector.replace(/^xpath=/, ""))
            : page.locator(selector);

          const value = row[s.dataKey] ?? s.value ?? "";

          try {
            if (s.type === "fill") {
              await locator.fill(String(value));
            } else if (s.type === "click") {
              await locator.click();
            } else if (s.type === "assert") {
              await locator.waitFor();
              const txt = await locator.innerText();
              if (!txt.includes(String(value))) {
                throw new Error("Assertion text mismatch");
              }
            }

            run.stepsLog.push({ index: i, status: "PASSED", action: s.type, target: s.target });
          } catch (err) {
            run.stepsLog.push({
              index: i,
              status: "FAILED",
              action: s.type,
              target: s.target,
              message: err.message
            });
            run.status = "FAILED";
          }
        }
      }
    } catch (err) {
      run.stepsLog.push({
        index: -1,
        status: "FAILED",
        message: "Run-level error: " + err.message
      });
      run.status = "FAILED";
    } finally {
      if (browser) await browser.close();
      if (run.status !== "FAILED") run.status = "PASSED";
      run.finishedAt = new Date().toISOString();
    }
  })();
});

// ==============================================================
//         MANUAL TEST EXECUTION + AUTO DEFECT
// ==============================================================
app.post("/api/manual-tests/:id/execute", (req, res) => {
  const tc = findById(manualTests, req.params.id);
  if (!tc) return res.status(404).json({ message: "Manual test not found" });

  const { status, notes, actualResult, executedBy, severity, owner } = req.body;

  tc.status = status || "Not Run";
  tc.lastRunStatus = tc.status;
  tc.lastRunAt = new Date().toISOString();
  tc.lastRunBy = executedBy || "manual";
  tc.lastRunNotes = notes || "";
  tc.lastRunActual = actualResult || "";
  tc.updatedAt = new Date().toISOString();

  let createdDefect = null;

  if (tc.status === "Failed") {
    const bug = {
      id: newId("bug_"),
      key: "BUG-" + (defectsStore.length + 1),
      title: `[Manual] Failure in ${tc.name}`,
      description: notes || actualResult || "",
      severity: severity || "Medium",
      status: "New",
      owner: owner || "",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    defectsStore.push(bug);
    createdDefect = bug;
  }

  res.json({ manualTest: tc, defect: createdDefect });
});

// ==============================================================
//                     REQUIREMENTS / EXEC LISTS / TEMPLATES
// ==============================================================
app.get("/api/requirements", (req, res) => res.json(requirements));
app.post("/api/requirements", (req, res) => {
  const b = req.body || {};
  const obj = {
    id: uuidv4(),
    key: b.key || "REQ-" + (requirements.length + 1),
    title: b.title || "Untitled",
    description: b.description || "",
    priority: b.priority || "Medium",
    tags: b.tags || [],
    linkedFlowIds: b.linkedFlowIds || [],
    linkedManualTestIds: b.linkedManualTestIds || [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  requirements.push(obj);
  res.status(201).json(obj);
});

app.get("/api/executionlists", (req, res) => res.json(executionLists));
app.post("/api/executionlists", (req, res) => {
  const b = req.body || {};
  const obj = {
    id: uuidv4(),
    name: b.name || "Execution List",
    description: b.description || "",
    tags: b.tags || [],
    risk: b.risk || "Medium",
    manualTestIds: b.manualTestIds || [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  executionLists.push(obj);
  res.status(201).json(obj);
});

app.get("/api/templates", (req, res) => res.json(templates));
app.post("/api/templates", (req, res) => {
  const b = req.body || {};
  const obj = {
    id: uuidv4(),
    name: b.name || "Test Template",
    description: b.description || "",
    flowId: b.flowId || null,
    defaultDataSetId: b.defaultDataSetId || null,
    tags: b.tags || [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  templates.push(obj);
  res.status(201).json(obj);
});

// ==============================================================
//                         HEALTH
// ==============================================================
app.get("/api", (req, res) => {
  res.json({ ok: true, message: "NexaFlow backend running" });
});

// ==============================================================
//                         SPA FALLBACK
// ==============================================================
app.get("*", (req, res) => {
  if (req.path.startsWith("/api/"))
    return res.status(404).json({ message: "API route not found" });

  res.sendFile(path.join(frontendDir, "index.html"));
});

// ==============================================================
//                        START SERVER
// ==============================================================
app.listen(PORT, "0.0.0.0", () => {
  console.log(`🔥 NexaFlow backend running on http://localhost:${PORT}`);
});
