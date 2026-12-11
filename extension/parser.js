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

  function buildColumnMap(headerRow, specs, fallback) {
    var map = {};
    if (headerRow) {
      var cells = getDirectCells(headerRow);
      for (var i = 0; i < cells.length; i++) {
        var label = cleanText(cells[i].textContent).toLowerCase();
        for (var key in specs) {
          if (Object.prototype.hasOwnProperty.call(specs, key) && map[key] === undefined) {
            if (specs[key].test(label)) {
              map[key] = i;
            }
          }
        }
      }
    }
    var hasKnown = Object.keys(map).length >= 3;
    if (!hasKnown) return fallback;
    for (var fbKey in fallback) {
      if (Object.prototype.hasOwnProperty.call(fallback, fbKey) && map[fbKey] === undefined) {
        map[fbKey] = fallback[fbKey];
      }
    }
    return map;
  }

  var OUTER_SPECS = {
    slNo: /^sl\.?\s*no/i,
    classNbr: /class\s*nbr|class\s*no|class\s*number/i,
    courseCode: /course\s*code/i,
    courseTitle: /course\s*title|course\s*name/i,
    courseType: /course\s*type/i,
    courseSystem: /course\s*system/i,
    faculty: /faculty/i,
    slot: /slot/i,
    courseMode: /course\s*mode/i,
  };

  var OUTER_FALLBACK = {
    slNo: 0,
    classNbr: 1,
    courseCode: 2,
    courseTitle: 3,
    courseType: 4,
    courseSystem: 5,
    faculty: 6,
    slot: 7,
    courseMode: 8,
  };

  var INNER_SPECS = {
    slNo: /^sl\.?\s*no/i,
    title: /mark\s*title|assessment/i,
    maxMark: /max\.?\s*mark/i,
    weightagePct: /weightage\s*%|weight\s*%/i,
    status: /^status$/i,
    scoredMark: /scored\s*mark|marks?\s*scored/i,
    weightageMark: /weightage\s*mark|weighted\s*mark/i,
  };

  var INNER_FALLBACK = {
    slNo: 0,
    title: 1,
    maxMark: 2,
    weightagePct: 3,
    status: 4,
    scoredMark: 5,
    weightageMark: 6,
  };

  function isHeaderRow(tr) {
    if (!tr) return false;
    if (tr.classList && (tr.classList.contains("tableHeader") || tr.classList.contains("tableHeader-level1"))) {
      return true;
    }
    var cells = getDirectCells(tr);
    return cells.length > 0 && cells.every(function (c) { return c.tagName === "TH"; });
  }

  function parseAssessmentTable(innerTable) {
    var rows = getDirectRows(innerTable);
    if (rows.length === 0) return [];

    var headerRow = null;
    var startIdx = 0;
    if (isHeaderRow(rows[0])) {
      headerRow = rows[0];
      startIdx = 1;
    } else {
      var firstCells = getDirectCells(rows[0]).map(function (c) { return cleanText(c.textContent); });
      if (firstCells.some(function (t) { return /mark\s*title/i.test(t); })) {
        headerRow = rows[0];
        startIdx = 1;
      }
    }

    var cols = buildColumnMap(headerRow, INNER_SPECS, INNER_FALLBACK);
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
      var statusRaw = cleanText(cells[cols.status] ? cells[cols.status].textContent : "");
      var scoredRaw = cleanText(cells[cols.scoredMark] ? cells[cols.scoredMark].textContent : "");
      var weightMarkRaw = cleanText(cells[cols.weightageMark] ? cells[cols.weightageMark].textContent : "");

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
    return assessments;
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
    var rows = getDirectRows(table);
    if (rows.length === 0) return [];

    var headerRow = null;
    var startIdx = 0;
    for (var h = 0; h < Math.min(rows.length, 3); h++) {
      if (isHeaderRow(rows[h]) || getDirectCells(rows[h]).some(function (c) { return /course\s*code/i.test(cleanText(c.textContent)); })) {
        headerRow = rows[h];
        startIdx = h + 1;
        break;
      }
    }

    var cols = buildColumnMap(headerRow, OUTER_SPECS, OUTER_FALLBACK);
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
      var courseTitle = cleanText(directCells[cols.courseTitle] ? directCells[cols.courseTitle].textContent : "");
      var courseType = normalizeCourseType(directCells[cols.courseType] ? directCells[cols.courseType].textContent : "");
      var faculty = cleanText(directCells[cols.faculty] ? directCells[cols.faculty].textContent : "");
      var slot = cleanText(directCells[cols.slot] ? directCells[cols.slot].textContent : "").toUpperCase();

      var nextTr = rows[i + 1] || null;
      var innerTable = findNestedTable(null, nextTr);
      var assessments = innerTable ? parseAssessmentTable(innerTable) : [];
      if (innerTable && nextTr) {
        i += 1;
      }

      courses.push({
        classNbr: classNbr,
        courseCode: courseCode,
        courseTitle: courseTitle,
        courseType: courseType,
        faculty: faculty,
        slot: slot,
        assessments: assessments,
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
      semester: semester,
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
