(function (root) {
  "use strict";

  function cleanText(value) {
    return String(value == null ? "" : value)
      .replace(/\u00a0/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function parseNumber(value) {
    var text = cleanText(value);
    if (!text) return null;
    if (/^(-+|--|na|n\/a|nil|null|not\s*uploaded|yet\s*to\s*be\s*uploaded|pending)$/i.test(text)) {
      return null;
    }
    var match = text.match(/-?\d+(?:\.\d+)?/);
    if (!match) return null;
    var num = Number(match[0]);
    return Number.isFinite(num) ? num : null;
  }

  function isAbsentValue(status, scoredRaw) {
    var s = cleanText(status);
    var m = cleanText(scoredRaw);
    return /^ab(sent)?$/i.test(s) || /^ab(sent)?$/i.test(m);
  }

  function normalizeCourseType(rawType) {
    var t = cleanText(rawType);
    if (/embedded.*theory/i.test(t) || /^et$/i.test(t)) return "Embedded Theory";
    if (/embedded.*lab/i.test(t) || /^el$/i.test(t)) return "Embedded Lab";
    if (/lab/i.test(t) || /^(ela|lo)$/i.test(t)) return "Lab Only";
    if (/theory/i.test(t) || /^(eth|th)$/i.test(t)) return "Theory Only";
    return t || "Theory Only";
  }

  function extractSemester(doc) {
    if (!doc) return null;
    var select = doc.querySelector("select#semesterSubId, select[name='semesterSubId']");
    if (select) {
      var selected = select.querySelector("option[selected]") || select.options[select.selectedIndex];
      var optText = selected ? cleanText(selected.textContent) : "";
      if (optText && !/choose|select/i.test(optText)) {
        return optText;
      }
    }

    var allSelects = doc.querySelectorAll("select");
    for (var s = 0; s < allSelects.length; s++) {
      var sel = allSelects[s];
      var selOpt = (sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex] : null) || sel.querySelector("option[selected]");
      var selText = selOpt ? cleanText(selOpt.textContent) : "";
      if (/\b(?:Fall|Winter|Summer|Tri)[-\s]*(?:Semester|Sem)?\s*\d{4}/i.test(selText)) {
        return selText;
      }
    }

    var candidates = doc.querySelectorAll("h1, h2, h3, h4, h5, label, span, div, p, caption, strong");
    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (el.children && el.children.length > 3) continue;
      var text = cleanText(el.textContent);
      var match = text.match(/\b((?:Fall|Winter|Summer|Tri)[-\s]*(?:Semester|Sem)?\s*\d{4}(?:-\d{2,4})?)\b/i);
      if (match) {
        return cleanText(match[1]);
      }
    }
    return null;
  }

  function getDirectRows(table) {
    var rows = [];
    if (!table) return rows;
    var children = table.children;
    for (var i = 0; i < children.length; i++) {
      var child = children[i];
      if (child.tagName === "TR") {
        rows.push(child);
      } else if (child.tagName === "THEAD" || child.tagName === "TBODY" || child.tagName === "TFOOT") {
        var sub = child.children;
        for (var j = 0; j < sub.length; j++) {
          if (sub[j].tagName === "TR") rows.push(sub[j]);
        }
      }
    }
    return rows;
  }

  function getDirectCells(tr) {
    var cells = [];
    if (!tr) return cells;
    var children = tr.children;
    for (var i = 0; i < children.length; i++) {
      var tag = children[i].tagName;
      if (tag === "TD" || tag === "TH") cells.push(children[i]);
    }
    return cells;
  }

  function hasHeaderMatch(headerRow, specs, requiredKeys) {
    if (!headerRow) return false;
    var cells = getDirectCells(headerRow);
    var found = {};
    for (var i = 0; i < cells.length; i++) {
      var label = cleanText(cells[i].textContent).toLowerCase();
      for (var key in specs) {
        if (Object.prototype.hasOwnProperty.call(specs, key) && found[key] === undefined) {
          if (specs[key].test(label)) {
            found[key] = i;
          }
        }
      }
    }
    for (var r = 0; r < requiredKeys.length; r++) {
      if (found[requiredKeys[r]] === undefined) return false;
    }
    return found;
  }

  var ATTENDANCE_HEADER_RE = /\b(attendance|attended|total\s*classes|percentage|debar)\b/i;

  function tableHasAttendanceHeader(table) {
    var rows = getDirectRows(table);
    var limit = Math.min(rows.length, 2);
    for (var i = 0; i < limit; i++) {
      if (rows[i].querySelector("table")) continue;
      if (i > 0 && !isHeaderRow(rows[i])) continue;
      var cells = getDirectCells(rows[i]);
      for (var j = 0; j < cells.length; j++) {
        if (ATTENDANCE_HEADER_RE.test(cleanText(cells[j].textContent))) {
          return true;
        }
      }
    }
    return false;
  }

  var OUTER_SPECS = {
    slNo: /^sl\.?\s*no/i,
    classNbr: /class\s*(?:nbr|no|number)/i,
    courseCode: /course\s*code/i,
    courseTitle: /course\s*title|course\s*name/i,
    courseType: /course\s*type/i,
    courseSystem: /course\s*system/i,
    faculty: /faculty/i,
    slot: /slot/i,
    courseMode: /course\s*mode/i,
  };

  var OUTER_REQUIRED = ["classNbr", "courseCode", "courseType", "faculty", "slot"];

  var INNER_SPECS = {
    slNo: /^sl\.?\s*no/i,
    title: /mark\s*title/i,
    maxMark: /max\.?\s*mark/i,
    weightagePct: /weightage\s*%/i,
    status: /^status$/i,
    scoredMark: /scored\s*mark/i,
    weightageMark: /weightage\s*mark/i,
  };

  var INNER_REQUIRED = ["title", "maxMark", "weightagePct", "scoredMark"];

  function isHeaderRow(tr) {
    if (!tr) return false;
    if (tr.classList && (tr.classList.contains("tableHeader") || tr.classList.contains("tableHeader-level1"))) {
      return true;
    }
    var cells = getDirectCells(tr);
    return cells.length > 0 && cells.every(function (c) { return c.tagName === "TH"; });
  }

  function parseAssessmentTable(innerTable) {
    if (!innerTable || tableHasAttendanceHeader(innerTable)) {
      return { valid: false, assessments: [] };
    }
    var rows = getDirectRows(innerTable);
    if (rows.length === 0) return { valid: false, assessments: [] };

    var headerRow = null;
    var startIdx = 0;
    var cols = false;
    for (var h = 0; h < Math.min(rows.length, 3); h++) {
      var candidate = hasHeaderMatch(rows[h], INNER_SPECS, INNER_REQUIRED);
      if (candidate) {
        headerRow = rows[h];
        startIdx = h + 1;
        cols = candidate;
        break;
      }
    }
    if (!cols) return { valid: false, assessments: [] };

    var assessments = [];

    for (var i = startIdx; i < rows.length; i++) {
      var tr = rows[i];
      if (isHeaderRow(tr)) continue;
      var cells = getDirectCells(tr);
      if (cells.length < 4) continue;

      var firstText = cleanText(cells[0] ? cells[0].textContent : "");
      var titleText = cleanText(cells[cols.title] ? cells[cols.title].textContent : "");
      if (!titleText || /^(total|grand\s*total)$/i.test(titleText) || /^(total|grand\s*total)$/i.test(firstText)) {
        continue;
      }

      var maxMark = parseNumber(cells[cols.maxMark] ? cells[cols.maxMark].textContent : "");
      var weightagePct = parseNumber(cells[cols.weightagePct] ? cells[cols.weightagePct].textContent : "");
      var statusRaw = cols.status !== undefined && cells[cols.status] ? cleanText(cells[cols.status].textContent) : "";
      var scoredRaw = cleanText(cells[cols.scoredMark] ? cells[cols.scoredMark].textContent : "");
      var weightMarkRaw = cols.weightageMark !== undefined && cells[cols.weightageMark] ? cleanText(cells[cols.weightageMark].textContent) : "";

      var absent = isAbsentValue(statusRaw, scoredRaw);
      var scoredMark = absent ? null : parseNumber(scoredRaw);
      var weightageMark = absent ? null : parseNumber(weightMarkRaw);

      var status = absent
        ? "Absent"
        : (statusRaw || (scoredMark === null ? "Pending" : "Present"));

      assessments.push({
        title: titleText,
        maxMark: maxMark,
        weightagePct: weightagePct,
        status: status,
        absent: absent,
        scoredMark: scoredMark,
        weightageMark: weightageMark,
      });
    }
    return { valid: true, assessments: assessments };
  }

  function findNestedTable(courseRow, nextRow) {
    if (courseRow) {
      var inlineNested = courseRow.querySelector("table.customTable-level1, table");
      if (inlineNested) return inlineNested;
    }
    if (nextRow) {
      var nested = nextRow.querySelector("table.customTable-level1, table");
      if (nested) return nested;
    }
    return null;
  }

  function parseOuterTable(table) {
    if (!table || tableHasAttendanceHeader(table)) return [];
    var rows = getDirectRows(table);
    if (rows.length === 0) return [];

    var headerRow = null;
    var startIdx = 0;
    var cols = false;
    for (var h = 0; h < Math.min(rows.length, 3); h++) {
      var candidate = hasHeaderMatch(rows[h], OUTER_SPECS, OUTER_REQUIRED);
      if (candidate) {
        headerRow = rows[h];
        startIdx = h + 1;
        cols = candidate;
        break;
      }
    }
    if (!cols) return [];

    var courses = [];

    for (var i = startIdx; i < rows.length; i++) {
      var tr = rows[i];
      if (isHeaderRow(tr)) continue;

      // Skip wrapper rows that only hold a nested table
      var directCells = getDirectCells(tr);
      var hasNestedSelf = !!tr.querySelector("table");
      if (hasNestedSelf && directCells.length <= 2) continue;
      if (directCells.length < 5) continue;

      var courseCode = cleanText(directCells[cols.courseCode] ? directCells[cols.courseCode].textContent : "").toUpperCase();
      if (!courseCode || /course\s*code/i.test(courseCode)) continue;

      var classNbr = cleanText(directCells[cols.classNbr] ? directCells[cols.classNbr].textContent : "");
      var courseTitle = cols.courseTitle !== undefined && directCells[cols.courseTitle] ? cleanText(directCells[cols.courseTitle].textContent) : "";
      var courseType = normalizeCourseType(directCells[cols.courseType] ? directCells[cols.courseType].textContent : "");
      var faculty = cleanText(directCells[cols.faculty] ? directCells[cols.faculty].textContent : "");
      var slot = cleanText(directCells[cols.slot] ? directCells[cols.slot].textContent : "").toUpperCase();

      var nextTr = rows[i + 1] || null;
      var innerTable = findNestedTable(null, nextTr);
      if (!innerTable) continue;

      var parsedInner = parseAssessmentTable(innerTable);
      if (!parsedInner.valid) continue;

      i += 1;

      courses.push({
        classNbr: classNbr,
        courseCode: courseCode,
        courseTitle: courseTitle,
        courseType: courseType,
        faculty: faculty,
        slot: slot,
        assessments: parsedInner.assessments,
      });
    }
    return courses;
  }

  function parseVtopMarks(doc) {
    var targetDoc = doc || (typeof document !== "undefined" ? document : null);
    if (!targetDoc) {
      return { semester: null, courses: [] };
    }

    var semester = extractSemester(targetDoc);
    var tables = targetDoc.querySelectorAll("table.customTable, #fixedTableContainer table, table");
    var courses = [];

    for (var i = 0; i < tables.length; i++) {
      var table = tables[i];
      if (table.classList && table.classList.contains("customTable-level1")) continue;
      // Ignore nested tables inside another table
      if (table.parentElement && table.parentElement.closest && table.parentElement.closest("table")) continue;

      var parsed = parseOuterTable(table);
      if (parsed.length > 0) {
        courses = courses.concat(parsed);
      }
    }

    return {
      parserVersion: 2,
      semester: courses.length > 0 ? semester : null,
      courses: courses,
    };
  }

  var api = {
    parseVtopMarks: parseVtopMarks,
    normalizeCourseType: normalizeCourseType,
    parseNumber: parseNumber,
    cleanText: cleanText,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  root.VAnalyseParser = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
