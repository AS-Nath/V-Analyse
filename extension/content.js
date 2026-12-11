(function () {
  "use strict";

  function sanitizeCourse(c) {
    return {
      classNbr: String(c.classNbr || "").trim(),
      courseCode: String(c.courseCode || "").trim().toUpperCase(),
      courseTitle: String(c.courseTitle || "").trim(),
      courseType: String(c.courseType || "Theory Only").trim(),
      faculty: String(c.faculty || "").trim(),
      slot: String(c.slot || "").trim().toUpperCase(),
      assessments: Array.isArray(c.assessments)
        ? c.assessments.map(function (a) {
            return {
              title: String(a.title || "").trim(),
              maxMark: typeof a.maxMark === "number" && Number.isFinite(a.maxMark) ? a.maxMark : null,
              weightagePct: typeof a.weightagePct === "number" && Number.isFinite(a.weightagePct) ? a.weightagePct : null,
              status: String(a.status || "").trim(),
              absent: Boolean(a.absent),
              scoredMark: typeof a.scoredMark === "number" && Number.isFinite(a.scoredMark) ? a.scoredMark : null,
              weightageMark: typeof a.weightageMark === "number" && Number.isFinite(a.weightageMark) ? a.weightageMark : null,
            };
          })
        : [],
    };
  }

  function scrapeSanitizedMarks() {
    if (!globalThis.VAnalyseParser || typeof globalThis.VAnalyseParser.parseVtopMarks !== "function") {
      throw new Error("VAnalyseParser is not loaded.");
    }
    var raw = globalThis.VAnalyseParser.parseVtopMarks(document);
    // Strict allow-list: zero student name, registration number, or account identifiers ever leave the page.
    return {
      parserVersion: raw.parserVersion || 1,
      semester: raw.semester ? String(raw.semester).trim() : null,
      courses: Array.isArray(raw.courses) ? raw.courses.map(sanitizeCourse) : [],
    };
  }

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage && !globalThis.__vAnalyseContentRegistered) {
    globalThis.__vAnalyseContentRegistered = true;
    chrome.runtime.onMessage.addListener(function (message, _sender, sendResponse) {
      if (!message || message.type !== "SCRAPE_VTOP_MARKS") return false;
      try {
        var data = scrapeSanitizedMarks();
        sendResponse({ ok: true, data: data });
      } catch (err) {
        sendResponse({ ok: false, error: err && err.message ? err.message : "Failed to parse VTOP marks." });
      }
      return false;
    });
  }
})();
