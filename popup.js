const CHINESE_NUMBER_MAP = {
  零: 0,
  〇: 0,
  一: 1,
  二: 2,
  两: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9
};
const RELATIVE_DAY_OFFSETS = {
  today: 0,
  tomorrow: 1,
  "day after tomorrow": 2,
  今天: 0,
  明天: 1,
  后天: 2,
  今日: 0,
  きょう: 0,
  本日: 0,
  明日: 1,
  あした: 1,
  あす: 1,
  明後日: 2,
  あさって: 2
};
const ENGLISH_MONTH_MAP = {
  january: 1,
  jan: 1,
  february: 2,
  feb: 2,
  march: 3,
  mar: 3,
  april: 4,
  apr: 4,
  may: 5,
  june: 6,
  jun: 6,
  july: 7,
  jul: 7,
  august: 8,
  aug: 8,
  september: 9,
  sep: 9,
  sept: 9,
  october: 10,
  oct: 10,
  november: 11,
  nov: 11,
  december: 12,
  dec: 12
};
const MIN_PANEL_CONFIDENCE = 0.7;
const MIN_EXPORT_CONFIDENCE = MIN_PANEL_CONFIDENCE;
const CONFIRMABLE_FIELDS = new Set(["title", "startAt", "endAt", "allDay"]);
const APP_MODE = document.body?.dataset.appMode === "web" ? "web" : "extension";
const IS_WEB_MODE = APP_MODE === "web";
const WEEKDAY_MAP = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
  周日: 0,
  周天: 0,
  星期日: 0,
  星期天: 0,
  周一: 1,
  星期一: 1,
  周二: 2,
  星期二: 2,
  周三: 3,
  星期三: 3,
  周四: 4,
  星期四: 4,
  周五: 5,
  星期五: 5,
  周六: 6,
  星期六: 6,
  月曜日: 1,
  月曜: 1,
  火曜日: 2,
  火曜: 2,
  水曜日: 3,
  水曜: 3,
  木曜日: 4,
  木曜: 4,
  金曜日: 5,
  金曜: 5,
  土曜日: 6,
  土曜: 6,
  日曜日: 0,
  日曜: 0
};

const elements = {
  sourceText: document.querySelector("#source-text"),
  sourceGuideLines: document.querySelectorAll(".source-guide-line"),
  pullSelection: document.querySelector("#pull-selection"),
  loadSample: document.querySelector("#load-sample"),
  parseEvents: document.querySelector("#parse-events"),
  confirmOpen: document.querySelector("#confirm-open"),
  exportIcs: document.querySelector("#export-ics"),
  timezone: document.querySelector("#timezone"),
  reminderMinutes: document.querySelector("#reminder-minutes"),
  summary: document.querySelector("#summary"),
  eventList: document.querySelector("#event-list"),
  cardTemplate: document.querySelector("#event-card-template")
};

const state = {
  events: [],
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  reminderMinutes: 30
};

if (elements.timezone) {
  elements.timezone.value = state.timezone;
}
if (elements.reminderMinutes) {
  elements.reminderMinutes.value = String(state.reminderMinutes);
}

bindOptional(elements.pullSelection, "click", pullSelectionFromPage);
bindOptional(elements.loadSample, "click", loadSampleText);
bindOptional(elements.parseEvents, "click", handleParse);
bindOptional(elements.confirmOpen, "click", confirmAndOpenCalendar);
bindOptional(elements.exportIcs, "click", exportCalendarFile);
bindOptional(elements.sourceText, "input", updateSourceGuide);
bindOptional(elements.timezone, "change", () => {
  state.timezone = elements.timezone.value.trim() || "UTC";
});
bindOptional(elements.reminderMinutes, "change", () => {
  state.reminderMinutes = getReminderMinutes();
});
updateSourceGuide();

function bindOptional(node, eventName, handler) {
  if (node) {
    node.addEventListener(eventName, handler);
  }
}

function setSummary(message) {
  if (elements.summary) {
    elements.summary.textContent = message;
  }
}

function setActionDisabled(disabled) {
  if (elements.confirmOpen) {
    elements.confirmOpen.disabled = disabled;
  }
  if (elements.exportIcs) {
    elements.exportIcs.disabled = disabled;
  }
}

function loadSampleText() {
  if (!elements.sourceText) {
    return;
  }
  elements.sourceText.value = [
    "种睫毛",
    "明天下午两点半",
    "me cute by mint"
  ].join("\n");
  updateSourceGuide();
}

async function pullSelectionFromPage() {
  if (!elements.sourceText) {
    return;
  }

  if (!window.chrome?.tabs?.query || !window.chrome?.scripting?.executeScript) {
    setSummary("Selected text is only available inside the Chrome extension.");
    return;
  }

  try {
    const [tab] = await window.chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      return;
    }

    const [result] = await window.chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => window.getSelection()?.toString() || ""
    });

    if (result?.result) {
      elements.sourceText.value = result.result.trim();
      updateSourceGuide();
    }
  } catch (error) {
    setSummary(`Failed to read page selection: ${error.message}`);
  }
}

function updateSourceGuide() {
  if (!elements.sourceText || !elements.sourceGuideLines.length) {
    return;
  }

  const lines = elements.sourceText.value.split("\n");
  elements.sourceGuideLines.forEach((lineNode, index) => {
    const hasContent = Boolean(lines[index]?.trim());
    lineNode.classList.toggle("is-hidden", hasContent);
  });
}

function handleParse() {
  if (!elements.sourceText) {
    return;
  }

  state.timezone = elements.timezone?.value.trim() || "UTC";
  state.reminderMinutes = getReminderMinutes();
  const sourceText = elements.sourceText.value;
  const lines = splitInput(sourceText);
  const parsedEvents = lines.map((line, index) => parseEventLine(line, index));
  state.events = keepHighestConfidenceEvent(consolidateBilingualEvents(parsedEvents));
  renderEvents();
}

function getReminderMinutes() {
  if (!elements.reminderMinutes) {
    return state.reminderMinutes;
  }

  const parsed = Number(elements.reminderMinutes.value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    elements.reminderMinutes.value = "30";
    return 30;
  }
  return Math.round(parsed);
}

function splitInput(text) {
  const rawLines = text
    .replace(/\r/g, "")
    .replace(/[。；;]+/g, "\n")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const mergedLines = [];
  for (const line of rawLines) {
    const previous = mergedLines.at(-1);
    const attachMode = previous ? getAttachMode(previous, line) : null;
    if (previous && attachMode) {
      mergedLines[mergedLines.length - 1] =
        attachMode === "location" ? `${previous} @ ${line}`.trim() : `${previous} ${line}`.trim();
      continue;
    }
    mergedLines.push(line);
  }

  return mergedLines;
}

function getAttachMode(previous, current) {
  const previousHasDateTime = hasDateTimeSignal(previous);
  const currentHasDateTime = hasDateTimeSignal(current);
  const previousHasLocation = hasLocationSignal(previous);
  const currentHasLocation = hasLocationSignal(current);

  if (!previousHasDateTime && currentHasDateTime) {
    return "detail";
  }

  if (previousHasDateTime && !previousHasLocation && currentHasLocation) {
    return "detail";
  }

  if (previousHasDateTime && !previousHasLocation && looksLikeStandaloneLocation(current)) {
    return "location";
  }

  if (!previousHasDateTime && !previousHasLocation && isLikelyDetailLine(current)) {
    return "detail";
  }

  return null;
}

function hasDateTimeSignal(text) {
  return Boolean(extractDateTime(text));
}

function hasLocationSignal(text) {
  return Boolean(extractLocation(text));
}

function isLikelyDetailLine(text) {
  return hasDateTimeSignal(text) || hasLocationSignal(text);
}

function looksLikeStandaloneLocation(text) {
  if (!text || hasDateTimeSignal(text) || hasLocationSignal(text)) {
    return false;
  }

  const compact = text.trim();
  if (compact.length > 40) {
    return false;
  }

  const words = compact.split(/\s+/).filter(Boolean);
  if (words.length > 6) {
    return false;
  }

  return true;
}

function parseEventLine(line, index) {
  const base = {
    id: crypto.randomUUID(),
    sourceText: line,
    title: "",
    startAt: "",
    endAt: "",
    allDay: false,
    location: "",
    notes: "",
    confidence: 0.45,
    userConfirmed: false
  };

  let working = stripBullet(line);

  const dateTimeInfo = extractDateTime(working);
  if (dateTimeInfo) {
    working = removeFragment(working, dateTimeInfo.matchedText);
    base.startAt = dateTimeInfo.startAt;
    base.endAt = dateTimeInfo.endAt;
    base.allDay = dateTimeInfo.allDay;
    base.confidence += dateTimeInfo.confidenceBoost;
  }

  const locationInfo = extractLocation(working);
  if (locationInfo) {
    working = locationInfo.remainingText
      ? cleanupTitle(locationInfo.remainingText)
      : removeFragment(working, locationInfo.matchedText);
    base.location = locationInfo.location;
    base.confidence += 0.1;
  }

  base.title = cleanupTitle(working) || inferFallbackTitle(line, index, base);
  base.notes = line;

  if (!base.startAt) {
    base.confidence -= 0.1;
  }

  return base;
}

function consolidateBilingualEvents(events) {
  const consolidated = [];

  for (const event of events) {
    const previous = consolidated.at(-1);
    if (previous && shouldMergeBilingualPair(previous, event)) {
      consolidated[consolidated.length - 1] = mergeEvents(previous, event);
      continue;
    }

    consolidated.push(event);
  }

  return consolidated;
}

function keepHighestConfidenceEvent(events) {
  if (events.length <= 1) {
    return events;
  }

  const bestEvent = events.reduce((best, current) =>
    getEffectiveConfidence(current) > getEffectiveConfidence(best) ? current : best
  );

  const auxiliaryNotes = events
    .filter((event) => event !== bestEvent)
    .map((event) => event.sourceText)
    .filter(Boolean);

  if (!auxiliaryNotes.length) {
    return [bestEvent];
  }

  return [
    {
      ...bestEvent,
      sourceText: [bestEvent.sourceText, ...auxiliaryNotes].join("\n"),
      notes: [bestEvent.notes, ...auxiliaryNotes].filter(Boolean).join("\n")
    }
  ];
}

function shouldMergeBilingualPair(left, right) {
  if (!hasDifferentLanguageBias(left.sourceText, right.sourceText)) {
    return false;
  }

  const sameStart = Boolean(left.startAt) && left.startAt === right.startAt;
  const sameEnd =
    (!left.endAt && !right.endAt) || (Boolean(left.endAt) && left.endAt === right.endAt);
  const compatibleLocation =
    !left.location ||
    !right.location ||
    normalizeLooseText(left.location) === normalizeLooseText(right.location);

  return sameStart && sameEnd && compatibleLocation;
}

function hasDifferentLanguageBias(leftText, rightText) {
  return getLanguageBias(leftText) !== getLanguageBias(rightText);
}

function getLanguageBias(text) {
  const hasLatin = /[A-Za-z]/.test(text);
  const hasHan = /[\u3400-\u9fff]/u.test(text);
  const hasKana = /[\u3040-\u30ff]/u.test(text);

  if (hasLatin && !hasHan && !hasKana) {
    return "latin";
  }
  if (hasLatin && (hasHan || hasKana)) {
    return "mixed";
  }
  if (hasKana) {
    return "kana";
  }
  if (hasHan) {
    return "han";
  }
  return "other";
}

function mergeEvents(left, right) {
  const primary = pickPreferredEvent(left, right);
  const secondary = primary === left ? right : left;

  return {
    ...primary,
    sourceText: `${left.sourceText}\n${right.sourceText}`,
    notes: [left.notes, right.notes].filter(Boolean).join("\n"),
    location: primary.location || secondary.location,
    confidence: Math.max(left.confidence, right.confidence),
    userConfirmed: left.userConfirmed || right.userConfirmed
  };
}

function pickPreferredEvent(left, right) {
  const leftBias = getLanguageBias(left.sourceText);
  const rightBias = getLanguageBias(right.sourceText);

  if (leftBias === "latin" && rightBias !== "latin") {
    return left;
  }
  if (rightBias === "latin" && leftBias !== "latin") {
    return right;
  }
  if (leftBias === "mixed" && rightBias !== "mixed") {
    return left;
  }
  if (rightBias === "mixed" && leftBias !== "mixed") {
    return right;
  }

  return left.title.length >= right.title.length ? left : right;
}

function normalizeLooseText(value) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function stripBullet(line) {
  return line
    .replace(/^[-*•]\s+/, "")
    .replace(/^\d+[.)]\s+/, "")
    .trim();
}

function extractLocation(text) {
  const patterns = [
    { pattern: /(?:地点|位置|場所|location|loc)\s*[:：]\s*([^,，;；。]+)/i, group: 1 },
    { pattern: /@([^\n,，;；。]+)/, group: 1 },
    { pattern: /\bat\s+([^,，;；。]+)$/i, group: 1 },
    {
      pattern: /^(.*?)(?:飞机|飛機|飞|飛)?去([^\s,，;；。]+)/u,
      group: 2,
      remainingGroup: 1
    },
    { pattern: /在([^,，;；。]+)$/u, group: 1 },
    { pattern: /去([^\s,，;；。]+)/u, group: 1 },
    {
      pattern: /^(.+?)\s+([^,，;；。]{1,24}?)で$/u,
      group: 2,
      remainingGroup: 1
    },
    {
      pattern: /^([^,，;；。]{1,24}?)\s*(?:で|にて)\s*(.+)$/u,
      group: 1,
      remainingGroup: 2
    }
  ];

  for (const entry of patterns) {
    const match = text.match(entry.pattern);
    if (match?.[entry.group]) {
      const candidate = cleanupTitle(match[entry.group]);
      if (looksLikeDateOrTimeOnly(candidate) || containsDateTimeSignal(candidate)) {
        continue;
      }

      return {
        matchedText: match[0],
        location: candidate,
        remainingText: entry.remainingGroup ? match[entry.remainingGroup] : ""
      };
    }
  }

  return null;
}

function looksLikeDateOrTimeOnly(value) {
  return /^(?:\d{1,2}(?::\d{2})?\s*(?:am|pm)?|\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}\s+(?:january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)\s+\d{4})$/iu.test(
    value
  );
}

function containsDateTimeSignal(value) {
  return (
    /(?:\d{1,4}年)?\d{1,2}月\d{1,2}(?:日|号)/u.test(value) ||
    /(?:上午|早上|凌晨|中午|下午|晚上)\s*[零〇一二两三四五六七八九十\d]{1,3}点/u.test(value) ||
    Boolean(extractDateTime(value))
  );
}

function extractDateTime(text) {
  return (
    extractAbsoluteDateTime(text) ||
    extractRelativeDateTime(text) ||
    extractWeekdayDateTime(text)
  );
}

function extractAbsoluteDateTime(text) {
  const chineseAbsoluteDate = extractChineseAbsoluteDateTime(text);
  if (chineseAbsoluteDate) {
    return chineseAbsoluteDate;
  }

  const englishNamedMonth = extractEnglishNamedMonthDateTime(text);
  if (englishNamedMonth) {
    return englishNamedMonth;
  }

  const patterns = [
    /(\d{4})[-/](\d{1,2})[-/](\d{1,2})\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|to|–|到)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i,
    /(\d{4})[-/](\d{1,2})[-/](\d{1,2})\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i,
    /(\d{4})[-/](\d{1,2})[-/](\d{1,2})/i,
    /(\d{1,2})[-/](\d{1,2})\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i,
    /(\d{1,2})[-/](\d{1,2})/i
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) {
      continue;
    }

    const parsed = buildAbsoluteDateTime(match);
    if (!parsed) {
      continue;
    }

    return {
      ...parsed,
      matchedText: match[0]
    };
  }

  return null;
}

function extractChineseAbsoluteDateTime(text) {
  const match = text.match(/(?:(\d{4})年)?(\d{1,2})月(\d{1,2})(?:日|号)/u);
  if (!match) {
    return null;
  }

  const now = new Date();
  const year = match[1] ? Number(match[1]) : now.getFullYear();
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || !month || !day) {
    return null;
  }

  const timeInfo = extractTimeRange(text);
  if (!timeInfo) {
    const start = formatDateOnly(year, month, day);
    const endDate = new Date(year, month - 1, day + 1);
    return {
      matchedText: match[0],
      startAt: `${start}T00:00`,
      endAt: `${formatDateOnly(
        endDate.getFullYear(),
        endDate.getMonth() + 1,
        endDate.getDate()
      )}T00:00`,
      allDay: true,
      confidenceBoost: 0.26
    };
  }

  return {
    matchedText: text.slice(
      match.index,
      (timeInfo.index ?? text.indexOf(timeInfo.matchedText)) + timeInfo.matchedText.length
    ),
    startAt: formatDateTime(year, month, day, timeInfo.startHour, timeInfo.startMinute),
    endAt: formatDateTime(year, month, day, timeInfo.endHour, timeInfo.endMinute),
    allDay: false,
    confidenceBoost: 0.4
  };
}

function extractEnglishNamedMonthDateTime(text) {
  const patterns = [
    /(\d{1,2})\s+(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)\s+(\d{4})(?:\s+at)?(?:\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?:\s*(?:-|to|–)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?)?)?/i,
    /(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sep|sept|october|oct|november|nov|december|dec)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,)?\s+(\d{4})(?:\s+at)?(?:\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?:\s*(?:-|to|–)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?)?)?/i
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) {
      continue;
    }

    const parsed = buildEnglishNamedMonthDateTime(match, pattern === patterns[0] ? "day-first" : "month-first");
    if (!parsed) {
      continue;
    }

    return {
      ...parsed,
      matchedText: match[0]
    };
  }

  return null;
}

function buildEnglishNamedMonthDateTime(match, order) {
  let day;
  let monthToken;
  let year;
  let hour;
  let minute;
  let meridiem;
  let endHour;
  let endMinute;
  let endMeridiem;

  if (order === "day-first") {
    day = Number(match[1]);
    monthToken = match[2].toLowerCase();
    year = Number(match[3]);
    hour = match[4] ? Number(match[4]) : null;
    minute = match[5] ? Number(match[5]) : 0;
    meridiem = match[6] || "";
    endHour = match[7] ? Number(match[7]) : null;
    endMinute = match[8] ? Number(match[8]) : 0;
    endMeridiem = match[9] || "";
  } else {
    monthToken = match[1].toLowerCase();
    day = Number(match[2]);
    year = Number(match[3]);
    hour = match[4] ? Number(match[4]) : null;
    minute = match[5] ? Number(match[5]) : 0;
    meridiem = match[6] || "";
    endHour = match[7] ? Number(match[7]) : null;
    endMinute = match[8] ? Number(match[8]) : 0;
    endMeridiem = match[9] || "";
  }

  const month = ENGLISH_MONTH_MAP[monthToken];
  if (!year || !month || !day) {
    return null;
  }

  if (hour === null) {
    const start = formatDateOnly(year, month, day);
    const endDate = new Date(year, month - 1, day + 1);
    return {
      startAt: `${start}T00:00`,
      endAt: `${formatDateOnly(
        endDate.getFullYear(),
        endDate.getMonth() + 1,
        endDate.getDate()
      )}T00:00`,
      allDay: true,
      confidenceBoost: 0.25
    };
  }

  const normalizedHour = normalizeHour(hour, meridiem);
  const resolvedEndHour =
    endHour === null ? normalizedHour + 1 : normalizeHour(endHour, endMeridiem || meridiem);
  const resolvedEndMinute = endHour === null ? minute : endMinute;

  return {
    startAt: formatDateTime(year, month, day, normalizedHour, minute),
    endAt: formatDateTime(year, month, day, resolvedEndHour, resolvedEndMinute),
    allDay: false,
    confidenceBoost: 0.38
  };
}

function buildAbsoluteDateTime(match) {
  const now = new Date();
  let year;
  let month;
  let day;
  let hour;
  let minute;
  let endHour;
  let endMinute;
  let meridiem;
  let endMeridiem;

  if (match[1]?.length === 4) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
    hour = match[4] ? Number(match[4]) : null;
    minute = match[5] ? Number(match[5]) : 0;
    meridiem = match[6] || "";
    endHour = match[7] ? Number(match[7]) : null;
    endMinute = match[8] ? Number(match[8]) : 0;
    endMeridiem = match[9] || "";
  } else {
    year = now.getFullYear();
    month = Number(match[1]);
    day = Number(match[2]);
    hour = match[3] ? Number(match[3]) : null;
    minute = match[4] ? Number(match[4]) : 0;
    meridiem = match[5] || "";
  }

  if (!year || !month || !day) {
    return null;
  }

  if (hour === null) {
    const start = formatDateOnly(year, month, day);
    const endDate = new Date(year, month - 1, day + 1);
    const end = formatDateOnly(
      endDate.getFullYear(),
      endDate.getMonth() + 1,
      endDate.getDate()
    );

    return {
      startAt: `${start}T00:00`,
      endAt: `${end}T00:00`,
      allDay: true,
      confidenceBoost: 0.2
    };
  }

  const normalizedHour = normalizeHour(hour, meridiem);
  const startAt = formatDateTime(year, month, day, normalizedHour, minute);
  let resolvedEndHour = endHour;
  let resolvedEndMinute = endMinute;

  if (resolvedEndHour === null) {
    resolvedEndHour = normalizedHour + 1;
    resolvedEndMinute = minute;
  } else {
    resolvedEndHour = normalizeHour(resolvedEndHour, endMeridiem || meridiem);
  }

  return {
    startAt,
    endAt: formatDateTime(year, month, day, resolvedEndHour, resolvedEndMinute),
    allDay: false,
    confidenceBoost: 0.35
  };
}

function extractRelativeDateTime(text) {
  const dayMatch = text.match(
    /(?:day after tomorrow|today|tomorrow|今天|明天|后天|今日|きょう|本日|明日|あした|あす|明後日|あさって)/iu
  );
  if (!dayMatch) {
    return null;
  }

  const baseDate = new Date();
  const dayToken = dayMatch[0].toLowerCase();
  const dayOffset = RELATIVE_DAY_OFFSETS[dayToken] ?? RELATIVE_DAY_OFFSETS[dayMatch[0]] ?? 0;
  baseDate.setDate(baseDate.getDate() + dayOffset);

  const timeInfo = extractTimeRange(text);
  if (!timeInfo) {
    const start = formatDateOnly(
      baseDate.getFullYear(),
      baseDate.getMonth() + 1,
      baseDate.getDate()
    );
    const nextDate = new Date(baseDate);
    nextDate.setDate(nextDate.getDate() + 1);

    return {
      matchedText: dayMatch[0],
      startAt: `${start}T00:00`,
      endAt: `${formatDateOnly(
        nextDate.getFullYear(),
        nextDate.getMonth() + 1,
        nextDate.getDate()
      )}T00:00`,
      allDay: true,
      confidenceBoost: 0.2
    };
  }

  return {
    matchedText: text.slice(
      dayMatch.index,
      (timeInfo.index ?? text.indexOf(timeInfo.matchedText)) + timeInfo.matchedText.length
    ),
    startAt: formatDateTime(
      baseDate.getFullYear(),
      baseDate.getMonth() + 1,
      baseDate.getDate(),
      timeInfo.startHour,
      timeInfo.startMinute
    ),
    endAt: formatDateTime(
      baseDate.getFullYear(),
      baseDate.getMonth() + 1,
      baseDate.getDate(),
      timeInfo.endHour,
      timeInfo.endMinute
    ),
    allDay: false,
    confidenceBoost: 0.3
  };
}

function extractWeekdayDateTime(text) {
  const weekdayPattern =
    /\b(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b|(?:周日|周天|周一|周二|周三|周四|周五|周六|星期天|星期日|星期一|星期二|星期三|星期四|星期五|星期六|月曜日|月曜|火曜日|火曜|水曜日|水曜|木曜日|木曜|金曜日|金曜|土曜日|土曜|日曜日|日曜)/iu;
  const weekdayMatch = text.match(weekdayPattern);
  if (!weekdayMatch) {
    return null;
  }

  const token = weekdayMatch[0].toLowerCase();
  const targetDay = WEEKDAY_MAP[token] ?? WEEKDAY_MAP[weekdayMatch[0]];
  if (targetDay === undefined) {
    return null;
  }

  const date = nextWeekday(targetDay);
  const timeInfo = extractTimeRange(text);
  if (!timeInfo) {
    const start = formatDateOnly(date.getFullYear(), date.getMonth() + 1, date.getDate());
    const nextDate = new Date(date);
    nextDate.setDate(nextDate.getDate() + 1);

    return {
      matchedText: weekdayMatch[0],
      startAt: `${start}T00:00`,
      endAt: `${formatDateOnly(
        nextDate.getFullYear(),
        nextDate.getMonth() + 1,
        nextDate.getDate()
      )}T00:00`,
      allDay: true,
      confidenceBoost: 0.15
    };
  }

  return {
    matchedText: text.slice(
      weekdayMatch.index,
      (timeInfo.index ?? text.indexOf(timeInfo.matchedText)) + timeInfo.matchedText.length
    ),
    startAt: formatDateTime(
      date.getFullYear(),
      date.getMonth() + 1,
      date.getDate(),
      timeInfo.startHour,
      timeInfo.startMinute
    ),
    endAt: formatDateTime(
      date.getFullYear(),
      date.getMonth() + 1,
      date.getDate(),
      timeInfo.endHour,
      timeInfo.endMinute
    ),
    allDay: false,
    confidenceBoost: 0.25
  };
}

function nextWeekday(targetDay) {
  const today = new Date();
  const result = new Date(today);
  const delta = (targetDay - today.getDay() + 7) % 7 || 7;
  result.setDate(today.getDate() + delta);
  return result;
}

function extractTimeRange(text) {
  const englishRangeMatch = text.match(
    /(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*(?:-|to|–|到)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i
  );
  if (englishRangeMatch) {
    const startHour = normalizeHour(Number(englishRangeMatch[1]), englishRangeMatch[3]);
    const startMinute = englishRangeMatch[2] ? Number(englishRangeMatch[2]) : 0;
    const fallbackMeridiem = englishRangeMatch[3];
    const endHour = normalizeHour(
      Number(englishRangeMatch[4]),
      englishRangeMatch[6] || fallbackMeridiem
    );
    const endMinute = englishRangeMatch[5] ? Number(englishRangeMatch[5]) : 0;
    return {
      matchedText: englishRangeMatch[0],
      index: englishRangeMatch.index,
      startHour,
      startMinute,
      endHour,
      endMinute
    };
  }

  const twentyFourHourRangeMatch = text.match(
    /(\d{1,2}):(\d{2})\s*(?:-|to|–|到)\s*(\d{1,2}):(\d{2})/
  );
  if (twentyFourHourRangeMatch) {
    return {
      matchedText: twentyFourHourRangeMatch[0],
      index: twentyFourHourRangeMatch.index,
      startHour: Number(twentyFourHourRangeMatch[1]),
      startMinute: Number(twentyFourHourRangeMatch[2]),
      endHour: Number(twentyFourHourRangeMatch[3]),
      endMinute: Number(twentyFourHourRangeMatch[4])
    };
  }

  const chineseRangeMatch = text.match(
    /(上午|早上|凌晨|中午|下午|晚上)?\s*([零〇一二两三四五六七八九十\d]{1,3})点(?:(半)|([零〇一二两三四五六七八九十\d]{1,3})分?)?\s*(?:左右)?\s*(?:-|到)\s*(上午|早上|凌晨|中午|下午|晚上)?\s*([零〇一二两三四五六七八九十\d]{1,3})点(?:(半)|([零〇一二两三四五六七八九十\d]{1,3})分?)?\s*(?:左右)?/u
  );
  if (chineseRangeMatch) {
    const startHour = normalizeChineseHour(
      parseLocalizedNumber(chineseRangeMatch[2]),
      chineseRangeMatch[1] || ""
    );
    const startMinute = chineseRangeMatch[3]
      ? 30
      : parseLocalizedNumber(chineseRangeMatch[4] || "0");
    const endHour = normalizeChineseHour(
      parseLocalizedNumber(chineseRangeMatch[6]),
      chineseRangeMatch[5] || chineseRangeMatch[1] || ""
    );
    const endMinute = chineseRangeMatch[7]
      ? 30
      : parseLocalizedNumber(chineseRangeMatch[8] || "0");
    return {
      matchedText: chineseRangeMatch[0],
      index: chineseRangeMatch.index,
      startHour,
      startMinute,
      endHour,
      endMinute
    };
  }

  const japaneseRangeMatch = text.match(
    /(午前|午後|夕方|夜|正午)?\s*([零〇一二两三四五六七八九十\d]{1,3})時(?:(半)|([零〇一二两三四五六七八九十\d]{1,3})分?)?\s*(?:-|から|〜|~|ー|－)\s*(午前|午後|夕方|夜|正午)?\s*([零〇一二两三四五六七八九十\d]{1,3})時(?:(半)|([零〇一二两三四五六七八九十\d]{1,3})分?)?/u
  );
  if (japaneseRangeMatch) {
    const startHour = normalizeJapaneseHour(
      parseLocalizedNumber(japaneseRangeMatch[2]),
      japaneseRangeMatch[1] || ""
    );
    const startMinute = japaneseRangeMatch[3]
      ? 30
      : parseLocalizedNumber(japaneseRangeMatch[4] || "0");
    const endHour = normalizeJapaneseHour(
      parseLocalizedNumber(japaneseRangeMatch[6]),
      japaneseRangeMatch[5] || japaneseRangeMatch[1] || ""
    );
    const endMinute = japaneseRangeMatch[7]
      ? 30
      : parseLocalizedNumber(japaneseRangeMatch[8] || "0");
    return {
      matchedText: japaneseRangeMatch[0],
      index: japaneseRangeMatch.index,
      startHour,
      startMinute,
      endHour,
      endMinute
    };
  }

  const englishSingleMatch = text.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  if (englishSingleMatch) {
    const startHour = normalizeHour(Number(englishSingleMatch[1]), englishSingleMatch[3]);
    const startMinute = englishSingleMatch[2] ? Number(englishSingleMatch[2]) : 0;
    return {
      matchedText: englishSingleMatch[0],
      index: englishSingleMatch.index,
      startHour,
      startMinute,
      endHour: startHour + 1,
      endMinute: startMinute
    };
  }

  const twentyFourHourSingleMatch = text.match(/(\d{1,2}):(\d{2})/);
  if (twentyFourHourSingleMatch) {
    const startHour = Number(twentyFourHourSingleMatch[1]);
    const startMinute = Number(twentyFourHourSingleMatch[2]);
    return {
      matchedText: twentyFourHourSingleMatch[0],
      index: twentyFourHourSingleMatch.index,
      startHour,
      startMinute,
      endHour: startHour + 1,
      endMinute: startMinute
    };
  }

  const chineseSingleMatch = text.match(
    /(上午|早上|凌晨|中午|下午|晚上)?\s*([零〇一二两三四五六七八九十\d]{1,3})点(?:(半)|([零〇一二两三四五六七八九十\d]{1,3})分?)?\s*(?:左右)?/u
  );
  if (chineseSingleMatch) {
    const startHour = normalizeChineseHour(
      parseLocalizedNumber(chineseSingleMatch[2]),
      chineseSingleMatch[1] || ""
    );
    const startMinute = chineseSingleMatch[3]
      ? 30
      : parseLocalizedNumber(chineseSingleMatch[4] || "0");
    return {
      matchedText: chineseSingleMatch[0],
      index: chineseSingleMatch.index,
      startHour,
      startMinute,
      endHour: startHour + 1,
      endMinute: startMinute
    };
  }

  const japaneseSingleMatch = text.match(
    /(午前|午後|夕方|夜|正午)?\s*([零〇一二两三四五六七八九十\d]{1,3})時(?:(半)|([零〇一二两三四五六七八九十\d]{1,3})分?)?/u
  );
  if (japaneseSingleMatch) {
    const startHour = normalizeJapaneseHour(
      parseLocalizedNumber(japaneseSingleMatch[2]),
      japaneseSingleMatch[1] || ""
    );
    const startMinute = japaneseSingleMatch[3]
      ? 30
      : parseLocalizedNumber(japaneseSingleMatch[4] || "0");
    return {
      matchedText: japaneseSingleMatch[0],
      index: japaneseSingleMatch.index,
      startHour,
      startMinute,
      endHour: startHour + 1,
      endMinute: startMinute
    };
  }

  return null;
}

function normalizeChineseHour(hour, prefix) {
  if (prefix === "下午" || prefix === "晚上") {
    return hour < 12 ? hour + 12 : hour;
  }
  if (prefix === "早上" || prefix === "上午" || prefix === "凌晨") {
    return hour === 12 ? 0 : hour;
  }
  if (prefix === "中午") {
    return hour === 12 ? 12 : hour + 12;
  }
  return hour;
}

function normalizeJapaneseHour(hour, prefix) {
  if (prefix === "午後" || prefix === "夕方" || prefix === "夜") {
    return hour < 12 ? hour + 12 : hour;
  }
  if (prefix === "正午") {
    return hour === 0 ? 12 : hour === 12 ? 12 : hour + 12;
  }
  return hour;
}

function parseLocalizedNumber(token) {
  if (!token) {
    return 0;
  }
  if (/^\d+$/.test(token)) {
    return Number(token);
  }

  const normalized = token.replace(/两/g, "二").replace(/〇/g, "零");
  if (normalized === "十") {
    return 10;
  }
  if (normalized.includes("十")) {
    const [tensToken, onesToken] = normalized.split("十");
    const tens = tensToken ? CHINESE_NUMBER_MAP[tensToken] || 0 : 1;
    const ones = onesToken ? CHINESE_NUMBER_MAP[onesToken] || 0 : 0;
    return tens * 10 + ones;
  }

  return CHINESE_NUMBER_MAP[normalized] || 0;
}

function normalizeHour(hour, meridiem) {
  const lower = meridiem.toLowerCase();
  if (lower === "pm" && hour < 12) {
    return hour + 12;
  }
  if (lower === "am" && hour === 12) {
    return 0;
  }
  return hour;
}

function cleanupTitle(value) {
  return value
    .replace(/\s+/g, " ")
    .replace(/^[,，;；:：\-–\s]+/u, "")
    .replace(/^(?:我会|我要|我想|我會|我想要)\s*/u, "")
    .replace(/^(?:の|に|で)\s*(?=(?:リマインド|思い出して))/u, "")
    .replace(/\s*(?:提醒(?:我)?|记得)$/u, "")
    .replace(/\s*(?:リマインド(?:して)?|思い出して)$/u, "")
    .replace(/\s*在$/u, "")
    .replace(/\s*(?:は|を|に|へ)$/u, "")
    .replace(/\s*[-–,:：，。]\s*$/u, "")
    .trim();
}

function inferFallbackTitle(sourceText, index, event = null) {
  if (event?.startAt) {
    return "Reminder";
  }
  if (/(?:リマインド|思い出して)/u.test(sourceText)) {
    return "Reminder";
  }
  if (/(?:提醒|记得)/u.test(sourceText)) {
    return "Reminder";
  }
  return `Untitled event ${index + 1}`;
}

function removeFragment(text, fragment) {
  if (!fragment) {
    return text;
  }
  return cleanupTitle(text.replace(fragment, " "));
}

function formatDateOnly(year, month, day) {
  return [
    String(year).padStart(4, "0"),
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0")
  ].join("-");
}

function formatDateTime(year, month, day, hour, minute) {
  return `${formatDateOnly(year, month, day)}T${String(hour).padStart(2, "0")}:${String(
    minute
  ).padStart(2, "0")}`;
}

function renderEvents() {
  if (!elements.eventList) {
    return;
  }

  elements.eventList.innerHTML = "";

  if (!state.events.length) {
    setSummary("No events parsed yet.");
    setActionDisabled(true);
    elements.eventList.innerHTML =
      '<div class="empty-state">No usable lines found. Add text and parse again.</div>';
    return;
  }

  updateActionAvailability();
  const panelEvents = getPanelEvents();

  if (!panelEvents.length) {
    elements.eventList.innerHTML = buildReviewIssueMarkup(state.events);
    return;
  }

  panelEvents.forEach((event) => {
    const fragment = elements.cardTemplate.content.cloneNode(true);
    const card = fragment.querySelector(".event-card");
    const confidence = fragment.querySelector(".confidence");
    const sourceText = fragment.querySelector(".source-text");
    const fields = fragment.querySelectorAll("[data-field]");

    updateConfidenceBadge(confidence, event);
    sourceText.textContent = event.sourceText;

    fields.forEach((field) => {
      const key = field.dataset.field;
      if (field.type === "checkbox") {
        field.checked = Boolean(event[key]);
      } else if (field.type === "datetime-local") {
        field.value = event[key] || "";
      } else {
        field.value = event[key] || "";
      }

      field.addEventListener("change", () => {
        event[key] = field.type === "checkbox" ? field.checked : field.value.trim();
        if (CONFIRMABLE_FIELDS.has(key) && event.title && event.startAt) {
          event.userConfirmed = true;
          event.confidence = Math.max(event.confidence, 0.95);
          updateConfidenceBadge(confidence, event);
        }
        updateActionAvailability();
      });
    });

    elements.eventList.appendChild(card);
  });
}

function updateActionAvailability() {
  const parsedCount = state.events.filter((event) => event.startAt).length;
  const reviewCount = getLowConfidenceEvents().length;
  const hiddenCount = state.events.length - getPanelEvents().length;
  const panelConfidencePercent = formatConfidencePercent(MIN_PANEL_CONFIDENCE);

  if (hiddenCount > 0) {
    setSummary(
      `${state.events.length} candidate events, ${parsedCount} with date detected. ${hiddenCount} hidden because confidence is below ${panelConfidencePercent}%.`
    );
    setActionDisabled(true);
    return;
  }

  if (reviewCount > 0) {
    setSummary(
      `${state.events.length} candidate events, ${parsedCount} with date detected. ${reviewCount} need review before export. Edit the title or time to confirm them.`
    );
    setActionDisabled(true);
    return;
  }

  setSummary(`${state.events.length} candidate events, ${parsedCount} with date detected.`);
  setActionDisabled(false);
}

function updateConfidenceBadge(node, event) {
  const effectiveConfidence = getEffectiveConfidence(event);
  const percentage = formatConfidencePercent(effectiveConfidence);
  const label = event.userConfirmed ? "Confirmed" : "Confidence";
  node.innerHTML = `${label} <span class="confidence-score">${percentage}%</span>`;
}

function formatConfidencePercent(confidence) {
  return Math.max(0, Math.min(100, Math.round(confidence * 100)));
}

function getEffectiveConfidence(event) {
  return event.userConfirmed ? Math.max(event.confidence, 0.95) : event.confidence;
}

function getPanelEvents() {
  return state.events.filter((event) => getEffectiveConfidence(event) >= MIN_PANEL_CONFIDENCE);
}

function getLowConfidenceEvents() {
  return state.events.filter(
    (event) => event.title && event.startAt && getEffectiveConfidence(event) < MIN_EXPORT_CONFIDENCE
  );
}

function buildReviewIssueMarkup(events) {
  return events
    .map((event, index) => {
      const issues = getEventIssues(event);
      const score = formatConfidencePercent(getEffectiveConfidence(event));
      const issueText = issues.length ? `缺少：${issues.join("、")}` : "解析不够稳定，请修改标题或时间。";
      return `<div class="empty-state review-issue"><strong>Event ${index + 1} 未生成</strong><br>Confidence ${score}%<br>${escapeHtml(
        issueText
      )}</div>`;
    })
    .join("");
}

function getEventIssues(event) {
  const issues = [];
  if (!event.title || /^Reminder$/i.test(event.title)) {
    issues.push("标题");
  }
  if (!event.startAt) {
    issues.push("时间");
  }
  return issues;
}

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function exportCalendarFile() {
  void exportCalendarFileForMode({ intent: "download" });
}

async function confirmAndOpenCalendar() {
  await exportCalendarFileForMode({ intent: IS_WEB_MODE ? "share" : "open" });
}

async function exportCalendarFileForMode({ intent }) {
  const validEvents = state.events.filter((event) => event.title && event.startAt);
  if (!validEvents.length) {
    setSummary("Nothing exportable. At least one event needs a title and start time.");
    return;
  }

  const lowConfidenceEvents = getLowConfidenceEvents();
  if (lowConfidenceEvents.length) {
    const exportConfidencePercent = formatConfidencePercent(MIN_EXPORT_CONFIDENCE);
    setSummary(
      `${lowConfidenceEvents.length} event${lowConfidenceEvents.length > 1 ? "s" : ""} are below ${exportConfidencePercent}% confidence. Edit the title or time before exporting.`
    );
    return;
  }

  const ics = buildIcs(validEvents, state.timezone, state.reminderMinutes);
  const fileName = `calendar-gen-${Date.now()}.ics`;

  if (IS_WEB_MODE) {
    await handleWebCalendarExport(ics, fileName, validEvents.length, intent);
    return;
  }

  if (!window.chrome?.downloads?.download) {
    fallbackAnchorDownload(ics, fileName);
    setSummary(`Downloaded ${validEvents.length} events as .ics`);
    return;
  }

  try {
    const downloadId = await window.chrome.downloads.download({
      url: buildCalendarDataUrl(ics),
      filename: fileName,
      saveAs: false,
      conflictAction: "uniquify"
    });

    if (intent === "open") {
      await waitForDownloadComplete(downloadId);
      await window.chrome.downloads.open(downloadId);
      setSummary(
        "Confirmed. Downloaded the .ics file and asked macOS to open it with your default calendar app."
      );
      return;
    }

    setSummary(`Downloaded ${validEvents.length} events as .ics`);
  } catch (error) {
    fallbackAnchorDownload(ics, fileName);
    const actionText = intent === "open"
      ? "Downloaded the .ics file, but Chrome could not auto-open it. Open it from Downloads to import into Calendar."
      : `Downloaded ${validEvents.length} events as .ics`;
    setSummary(`${actionText} (${error.message})`);
  }
}

async function handleWebCalendarExport(ics, fileName, eventCount, intent) {
  if (intent === "share") {
    try {
      const shared = await shareCalendarFile(ics, fileName);
      if (shared) {
        setSummary(
          `Shared ${eventCount} events as .ics. On iPhone, choose Calendar or Files from the share sheet.`
        );
        return;
      }
    } catch (error) {
      if (error?.name === "AbortError") {
        setSummary("Share cancelled.");
        return;
      }
      fallbackAnchorDownload(ics, fileName);
      setSummary(`Downloaded ${eventCount} events as .ics (${error.message})`);
      return;
    }
  }

  fallbackAnchorDownload(ics, fileName);
  setSummary(`Downloaded ${eventCount} events as .ics`);
}

async function shareCalendarFile(ics, fileName) {
  if (!navigator.share || typeof File === "undefined") {
    return false;
  }

  const file = new File([ics], fileName, { type: "text/calendar;charset=utf-8" });
  if (navigator.canShare && !navigator.canShare({ files: [file] })) {
    return false;
  }

  await navigator.share({
    title: "Calendar Gen",
    text: "Import this .ics file into Calendar.",
    files: [file]
  });
  return true;
}

function fallbackAnchorDownload(ics, fileName) {
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function buildCalendarDataUrl(ics) {
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}

function waitForDownloadComplete(downloadId) {
  if (window.chrome?.downloads?.search) {
    return pollDownloadUntilComplete(downloadId);
  }

  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      window.chrome.downloads.onChanged.removeListener(handleChange);
      reject(new Error("Timed out waiting for the .ics download to finish."));
    }, 5000);

    function handleChange(delta) {
      if (delta.id !== downloadId || !delta.state?.current) {
        return;
      }

      if (delta.state.current === "complete") {
        clearTimeout(timeoutId);
        window.chrome.downloads.onChanged.removeListener(handleChange);
        resolve();
        return;
      }

      if (delta.state.current === "interrupted") {
        clearTimeout(timeoutId);
        window.chrome.downloads.onChanged.removeListener(handleChange);
        reject(new Error("The .ics download was interrupted."));
      }
    }

    window.chrome.downloads.onChanged.addListener(handleChange);
  });
}

async function pollDownloadUntilComplete(downloadId) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 5000) {
    const [downloadItem] = await window.chrome.downloads.search({ id: downloadId });
    if (downloadItem?.state === "complete") {
      return;
    }
    if (downloadItem?.state === "interrupted") {
      throw new Error("The .ics download was interrupted.");
    }
    await sleep(100);
  }

  throw new Error("Timed out waiting for the .ics download to finish.");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildIcs(events, timezone, reminderMinutes) {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Calendar Gen//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Calendar Gen Export"
  ];

  events.forEach((event) => {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${buildUid(event)}`);
    lines.push(`DTSTAMP:${toUtcStamp(new Date())}`);

    if (event.allDay) {
      const startDate = event.startAt.slice(0, 10).replaceAll("-", "");
      const endDate = (event.endAt || shiftDay(event.startAt, 1))
        .slice(0, 10)
        .replaceAll("-", "");
      lines.push(`DTSTART;VALUE=DATE:${startDate}`);
      lines.push(`DTEND;VALUE=DATE:${endDate}`);
    } else {
      lines.push(`DTSTART;TZID=${timezone}:${toIcsLocal(event.startAt)}`);
      lines.push(`DTEND;TZID=${timezone}:${toIcsLocal(event.endAt || event.startAt)}`);
    }

    lines.push(`SUMMARY:${escapeIcs(event.title)}`);
    if (event.location) {
      lines.push(`LOCATION:${escapeIcs(event.location)}`);
    }
    if (event.notes) {
      lines.push(`DESCRIPTION:${escapeIcs(event.notes)}`);
    }
    if (!event.allDay && reminderMinutes > 0) {
      lines.push("BEGIN:VALARM");
      lines.push(`TRIGGER:-PT${reminderMinutes}M`);
      lines.push("ACTION:DISPLAY");
      lines.push(`DESCRIPTION:${escapeIcs(event.title)}`);
      lines.push("END:VALARM");
    }
    lines.push("END:VEVENT");
  });

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

function buildUid(event) {
  const seed = `${event.title}-${event.startAt}-${event.location}`.toLowerCase();
  return `${hashString(seed)}@calendar-gen.local`;
}

function hashString(value) {
  let hash = 0;
  for (const char of value) {
    hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  }
  return hash.toString(16);
}

function toUtcStamp(date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function toIcsLocal(value) {
  return value.replace(/[-:]/g, "") + "00";
}

function shiftDay(dateTime, amount) {
  const date = new Date(dateTime);
  date.setDate(date.getDate() + amount);
  return `${formatDateOnly(date.getFullYear(), date.getMonth() + 1, date.getDate())}T00:00`;
}

function escapeIcs(value) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}
