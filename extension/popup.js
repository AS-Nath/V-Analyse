(function () {
  "use strict";

  const semesterPill = document.getElementById("semester-pill");
  const tokenInput = document.getElementById("sync-token");
  const toggleTokenBtn = document.getElementById("toggle-token");
  const rescanBtn = document.getElementById("rescan-btn");
  const syncBtn = document.getElementById("sync-btn");
  const statusBanner = document.getElementById("status-banner");
  const courseCountEl = document.getElementById("course-count");
  const courseListEl = document.getElementById("course-list");

  let currentPayload = null;

  function showStatus(kind, message) {
    statusBanner.className = `status-banner ${kind}`;
    statusBanner.textContent = message;
  }

  function clearStatus() {
    statusBanner.className = "status-banner hidden";
    statusBanner.textContent = "";
  }

  function badgeMeta(courseType) {
    switch (courseType) {
      case "Lab Only":
        return { label: "Lab", cls: "badge-lab" };
      case "Embedded Theory":
        return { label: "Embedded Theory", cls: "badge-emb-theory" };
      case "Embedded Lab":
        return { label: "Embedded Lab", cls: "badge-emb-lab" };
      case "Theory Only":
      default:
        return { label: "Theory", cls: "badge-theory" };
    }
  }

  function updateSyncEnabled() {
    const hasCourses = Boolean(currentPayload && Array.isArray(currentPayload.courses) && currentPayload.courses.length > 0);
    const hasToken = tokenInput.value.trim().length > 0;
    syncBtn.disabled = !(hasCourses && hasToken);
  }

  function isValidMarksCourse(course) {
    return Boolean(
      course &&
      course.courseCode &&
      course.classNbr &&
      course.slot &&
      course.faculty &&
      Array.isArray(course.assessments) &&
      course.assessments.length > 0
    );
  }

  function renderCourses(payload) {
    courseListEl.textContent = "";

    const rawCourses = payload && Array.isArray(payload.courses) ? payload.courses : [];
    const courses = rawCourses.filter(isValidMarksCourse);
    semesterPill.textContent = courses.length > 0 && payload && payload.semester ? payload.semester : "Not on Marks";
    courseCountEl.textContent = `${courses.length} course${courses.length === 1 ? "" : "s"}`;

    if (courses.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = "Open VTOP → Examinations → Marks and select a semester to sync.";
      courseListEl.appendChild(empty);
      updateSyncEnabled();
      return;
    }

    for (const course of courses) {
      const card = document.createElement("article");
      card.className = "course-card";

      const top = document.createElement("div");
      top.className = "course-top";

      const info = document.createElement("div");
      const code = document.createElement("div");
      code.className = "course-code";
      code.textContent = course.courseCode;

      const title = document.createElement("div");
      title.className = "course-title";
      title.textContent = course.courseTitle || "Untitled course";

      const meta = document.createElement("div");
      meta.className = "course-meta";
      const metaParts = [course.slot, course.faculty].filter(Boolean);
      if (course.classNbr) metaParts.push(`#${course.classNbr}`);
      meta.textContent = metaParts.join(" · ");

      info.appendChild(code);
      info.appendChild(title);
      info.appendChild(meta);

      const badgeInfo = badgeMeta(course.courseType);
      const badge = document.createElement("span");
      badge.className = `pill ${badgeInfo.cls}`;
      badge.textContent = badgeInfo.label;

      top.appendChild(info);
      top.appendChild(badge);
      card.appendChild(top);

      if (Array.isArray(course.assessments) && course.assessments.length > 0) {
        const table = document.createElement("table");
        table.className = "marks-table";

        const thead = document.createElement("thead");
        const headRow = document.createElement("tr");
        for (const [label, isNum] of [["Assessment", false], ["Score", true], ["Wt %", true]]) {
          const th = document.createElement("th");
          th.textContent = label;
          if (isNum) th.className = "num";
          headRow.appendChild(th);
        }
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement("tbody");
        for (const item of course.assessments) {
          const tr = document.createElement("tr");

          const tdTitle = document.createElement("td");
          tdTitle.textContent = item.title;

          const tdScore = document.createElement("td");
          tdScore.className = "num";
          if (item.absent) {
            tdScore.classList.add("mark-absent");
            tdScore.textContent = "Absent";
          } else if (item.scoredMark === null || item.scoredMark === undefined) {
            tdScore.classList.add("mark-pending");
            tdScore.textContent = item.maxMark != null ? `— / ${item.maxMark}` : "Pending";
          } else {
            tdScore.textContent = item.maxMark != null ? `${item.scoredMark} / ${item.maxMark}` : String(item.scoredMark);
          }

          const tdWt = document.createElement("td");
          tdWt.className = "num";
          tdWt.textContent = item.weightagePct != null ? `${item.weightagePct}%` : "—";

          tr.appendChild(tdTitle);
          tr.appendChild(tdScore);
          tr.appendChild(tdWt);
          tbody.appendChild(tr);
        }
        table.appendChild(tbody);
        card.appendChild(table);
      }

      courseListEl.appendChild(card);
    }

    updateSyncEnabled();
  }

  async function ensureInjectedAndScrape(tabId) {
    try {
      const existing = await chrome.tabs.sendMessage(tabId, { type: "SCRAPE_VTOP_MARKS" });
      if (existing && existing.ok && existing.data && existing.data.parserVersion === 2) {
        return existing;
      }
    } catch (_err) {
      // Content script is missing or orphaned (e.g. extension reloaded without refreshing tab)
    }

    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["parser.js", "content.js"],
    });
    return await chrome.tabs.sendMessage(tabId, { type: "SCRAPE_VTOP_MARKS" });
  }

  async function scanActiveTab() {
    clearStatus();
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || typeof tab.id !== "number") {
        showStatus("error", "No active browser tab found.");
        return;
      }

      const response = await ensureInjectedAndScrape(tab.id);
      if (!response || !response.ok) {
        currentPayload = null;
        renderCourses(null);
        showStatus("error", (response && response.error) || "Could not parse marks from this page.");
        return;
      }

      const raw = response.data || {};
      const validCourses = Array.isArray(raw.courses) ? raw.courses.filter(isValidMarksCourse) : [];
      currentPayload = {
        semester: validCourses.length > 0 ? raw.semester : null,
        courses: validCourses,
      };
      renderCourses(currentPayload);
    } catch (err) {
      currentPayload = null;
      renderCourses(null);
      const msg = err && err.message ? err.message : "";
      if (msg && !/receiving end does not exist|cannot access/i.test(msg)) {
        showStatus("error", msg);
      } else {
        showStatus("info", "Open a VTOP Marks page (or local marks HTML file with file access enabled) and click Re-scan Page.");
      }
    }
  }

  async function handleSync() {
    if (!currentPayload || !currentPayload.courses || currentPayload.courses.length === 0) {
      showStatus("error", "No courses to sync.");
      return;
    }
    const token = tokenInput.value.trim();
    if (!token) {
      showStatus("error", "Paste your Sync Token from V-Analyse first.");
      return;
    }

    syncBtn.disabled = true;
    syncBtn.textContent = "Syncing…";
    clearStatus();

    try {
      await chrome.storage.local.set({ syncToken: token });
      const response = await chrome.runtime.sendMessage({
        type: "SYNC_MARKS",
        payload: currentPayload,
        token: token,
      });

      if (!response || !response.ok) {
        showStatus("error", (response && response.error) || "Sync failed.");
        return;
      }

      const summary = response.result && response.result.summary ? response.result.summary : null;
      if (summary) {
        showStatus(
          "success",
          `Synced ${summary.coursesSynced} course(s): ${summary.marksCreated} added, ${summary.marksUpdated} updated, ${summary.marksUnchanged} unchanged.`
        );
      } else {
        showStatus("success", "Marks synced to V-Analyse!");
      }
    } catch (err) {
      showStatus("error", err && err.message ? err.message : "Sync failed.");
    } finally {
      syncBtn.textContent = "Sync to V-Analyse";
      updateSyncEnabled();
    }
  }

  async function init() {
    const stored = await chrome.storage.local.get("syncToken");
    if (stored && typeof stored.syncToken === "string") {
      tokenInput.value = stored.syncToken;
    }

    tokenInput.addEventListener("input", async () => {
      await chrome.storage.local.set({ syncToken: tokenInput.value.trim() });
      updateSyncEnabled();
    });

    toggleTokenBtn.addEventListener("click", () => {
      const showing = tokenInput.type === "text";
      tokenInput.type = showing ? "password" : "text";
      toggleTokenBtn.textContent = showing ? "Show" : "Hide";
      toggleTokenBtn.setAttribute("aria-label", showing ? "Show token" : "Hide token");
    });

    rescanBtn.addEventListener("click", scanActiveTab);
    syncBtn.addEventListener("click", handleSync);

    await scanActiveTab();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
