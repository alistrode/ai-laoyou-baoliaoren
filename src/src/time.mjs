const SHANGHAI_OFFSET_MS = 8 * 60 * 60 * 1000;
const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export function shanghaiParts(date = new Date()) {
  const shifted = new Date(date.getTime() + SHANGHAI_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
    weekday: shifted.getUTCDay(),
  };
}

export function pad(number, width = 2) {
  return String(number).padStart(width, "0");
}

export function shanghaiDateKey(date = new Date()) {
  const parts = shanghaiParts(date);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

export function shanghaiTimeKey(date = new Date()) {
  const parts = shanghaiParts(date);
  return `${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function shanghaiDateTimeLabel(date = new Date()) {
  const parts = shanghaiParts(date);
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}`;
}

export function shanghaiClockLabel(date = new Date()) {
  const parts = shanghaiParts(date);
  return `${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`;
}

export function dateLabel(dateKey) {
  const date = new Date(`${dateKey}T00:00:00+08:00`);
  const parts = shanghaiParts(date);
  return `${parts.year}年${parts.month}月${parts.day}日 · ${WEEKDAYS[parts.weekday]}`;
}

export function shortDateLabel(dateKey) {
  const date = new Date(`${dateKey}T00:00:00+08:00`);
  const parts = shanghaiParts(date);
  return `${parts.month}月${parts.day}日`;
}

export function ymdFromDate(date) {
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export function daysBetween(startKey, endKey) {
  const start = new Date(`${startKey}T00:00:00+08:00`).getTime();
  const end = new Date(`${endKey}T00:00:00+08:00`).getTime();
  return Math.round((end - start) / 86400000);
}

export function editionNumber(dateKey, epochKey) {
  return Math.max(1, daysBetween(epochKey, dateKey) + 1);
}

export function localDateTimeToUtc(dateKey, time = "00:00") {
  const [year, month, day] = dateKey.split("-").map(Number);
  const [hour, minute] = String(time).split(":").map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour, minute, 0) - SHANGHAI_OFFSET_MS);
}

export function nextSlot(now, times) {
  const parts = shanghaiParts(now);
  const ordered = [...times].sort();
  for (let dayOffset = 0; dayOffset <= 2; dayOffset++) {
    for (const time of ordered) {
      const dateKey = ymdFromDate(new Date(Date.UTC(parts.year, parts.month - 1, parts.day + dayOffset)));
      const candidate = localDateTimeToUtc(dateKey, time);
      if (candidate.getTime() > now.getTime() + 5000) {
        return { at: candidate.toISOString(), date: dateKey, time };
      }
    }
  }
  return null;
}

export function formatCountdown(targetIso, now = new Date()) {
  if (!targetIso) return "—";
  const delta = new Date(targetIso).getTime() - now.getTime();
  if (delta <= 0) return "即将开始";
  const totalMinutes = Math.round(delta / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 24) return `${Math.floor(hours / 24)} 天 ${hours % 24} 小时`;
  return hours > 0 ? `${hours} 小时 ${minutes} 分` : `${minutes} 分钟`;
}

export function recurringDayEvents(dateKey, now = new Date()) {
  const todayKey = shanghaiDateKey(now);
  const items = [
    { time: "08:00", title: "晨间自动采集", kind: "自动采集", note: "抓取官方博客、公开新闻、Hacker News 与 GitHub Releases，去重后入池。" },
    { time: "08:30", title: "今日内参 · 阅读节点", kind: "阅读节点", note: "日报已随 08:00 采集自动生成；这个时间点只是提醒你：茶泡好了，可以读了。" },
    { time: "12:30", title: "午间补料", kind: "自动采集", note: "补充亚洲时段的新消息，旧条目保留、新条目补位。" },
    { time: "18:30", title: "傍晚补采与晚报", kind: "自动采集", note: "覆盖欧美白天时段，更新当日日报与往期归档。" },
    { time: "23:30", title: "当日归档", kind: "自动归档", note: "把最后一版内参写入 archive 与 reports，供往期回看。" },
  ];
  return items.map((item) => {
    const at = localDateTimeToUtc(dateKey, item.time).toISOString();
    let status = "upcoming";
    if (todayKey > dateKey) status = "done";
    else if (todayKey === dateKey && now.getTime() >= new Date(at).getTime()) status = "done";
    else if (todayKey === dateKey) status = "upcoming";
    return { ...item, id: `auto-${dateKey}-${item.time}`, date: dateKey, at, status, recurring: true };
  });
}

export function decorateCalendar(seed, now = new Date()) {
  const todayKey = shanghaiDateKey(now);
  const events = seed.map((event) => {
    const at = localDateTimeToUtc(event.date, event.time || "10:00").toISOString();
    let status = "upcoming";
    if (event.date < todayKey) status = "past";
    else if (event.date === todayKey) status = new Date(at).getTime() <= now.getTime() ? "past" : "today";
    return { ...event, at, status };
  });
  const order = { today: 0, upcoming: 1, past: 2 };
  events.sort((a, b) => {
    const byStatus = order[a.status] - order[b.status];
    if (byStatus !== 0) return byStatus;
    return a.at.localeCompare(b.at);
  });
  return events;
}
