import { useState } from "react";
import { Icon } from "./Icon.jsx";
import { EVENT_TEMPLATES, usePersisted } from "../constants.js";
import { canManageChurchData } from "../roles.js";
import { recordAuditLog } from "../auditLogs.js";


// ─── EVENTS VIEW ──────────────────────────────────────────────────────────────
function EventsView({ events, setEvents, attendance, setAttendance, members, visitors = [], theme, showNotif, currentUser, completionPin }) {
  const [showModal, setShowModal] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [showEditTemplate, setShowEditTemplate] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState(null);
  const [templateForm, setTemplateForm] = useState({ name: "", type: "Weekly Service", time: "" });
  const [templates, setTemplates] = usePersisted("event_templates", EVENT_TEMPLATES, currentUser?.id ?? null);
  const [form, setForm] = useState({ name: "", type: "Weekly Service", date: "", time: "", status: "Upcoming" });
  const [editEvent, setEditEvent] = useState(null); // null | event row
  const [searchQuery, setSearchQuery] = useState("");
  const [showAttendanceModal, setShowAttendanceModal] = useState(false);
  const [selectedEventForAttendance, setSelectedEventForAttendance] = useState(null);
  const [attendanceSearchQuery, setAttendanceSearchQuery] = useState("");
  const [attendanceListTab, setAttendanceListTab] = useState("all");
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [templateToDelete, setTemplateToDelete] = useState(null);
  const [eventToDelete, setEventToDelete] = useState(null);
  const [selectedYear, setSelectedYear] = useState(() => new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().getMonth());

  const applyTemplate = t => { setForm(f => ({ ...f, name: t.name, type: t.type, time: t.time })); setShowTemplates(false); setShowModal(true); };

  const openEditTemplate = (t, idx) => {
    setEditingTemplate(idx);
    setTemplateForm({ name: t.name, type: t.type, time: t.time });
    setShowEditTemplate(true);
  };

  const openCreateTemplate = () => {
    setEditingTemplate(null);
    setTemplateForm({ name: "", type: "Weekly Service", time: "" });
    setShowEditTemplate(true);
  };

  const handleSaveTemplate = () => {
    if (!templateForm.name || !templateForm.type || !templateForm.time) {
      showNotif("Please fill all fields", "error");
      return;
    }

    const updated = [...templates];
    if (editingTemplate === null) {
      updated.push(templateForm);
    } else {
      updated[editingTemplate] = templateForm;
    }
    setTemplates(updated);
    showNotif(editingTemplate === null ? "Template added" : "Template updated");
    setShowEditTemplate(false);
    setEditingTemplate(null);
    setTemplateForm({ name: "", type: "Weekly Service", time: "" });
  };

  const deleteTemplate = (idx) => {
    setTemplateToDelete(idx);
    setShowConfirmDelete(true);
  };

  const confirmDeleteTemplate = () => {
    if (templateToDelete !== null) {
      setTemplates(prev => prev.filter((_, i) => i !== templateToDelete));
      showNotif("Template deleted");
      setShowConfirmDelete(false);
      setTemplateToDelete(null);
    }
  };

  const handleAdd = async () => {
    if (!form.name || !form.date) return;
    const ids = events.map(e => parseInt(e.id.slice(1))).filter(n => !isNaN(n));
    const newId = `E${String(ids.length > 0 ? Math.max(...ids) + 1 : 1).padStart(3, "0")}`;
    const created = { id: newId, ...form };
    setEvents(prev => [created, ...prev]);
    showNotif("Event created"); setShowModal(false);
    setForm({ name: "", type: "Weekly Service", date: "", time: "", status: "Upcoming" });
    try {
      await recordAuditLog({
        actor: currentUser,
        action: "event_created",
        target: newId,
        source: "events",
        metadata: created,
      });
    } catch {}
  };

  const openCreate = () => {
    setEditEvent(null);
    setForm({ name: "", type: "Weekly Service", date: "", time: "", status: "Upcoming" });
    setShowModal(true);
  };

  const openEdit = (ev) => {
    setEditEvent(ev);
    setForm({
      name: ev.name || "",
      type: ev.type || "Weekly Service",
      date: ev.date || "",
      time: ev.time || "",
      status: ev.status || "Upcoming",
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!form.name || !form.date) return;
    if (!editEvent) {
      await handleAdd();
      return;
    }

    const before = editEvent;
    const after = { ...before, ...form };
    setEvents((prev) => prev.map((e) => (e.id === before.id ? after : e)));
    showNotif("Event updated");
    setShowModal(false);

    try {
      const fieldsToTrack = ["name", "type", "date", "time", "status"];
      const changedFields = fieldsToTrack
        .map((field) => {
          const beforeVal = before[field] ?? "";
          const afterVal = after[field] ?? "";
          if (String(beforeVal) === String(afterVal)) return null;
          return { field, before: beforeVal || null, after: afterVal || null };
        })
        .filter(Boolean);

      await recordAuditLog({
        actor: currentUser,
        action: "event_updated",
        target: before.id,
        source: "events",
        metadata: { eventId: before.id, changedFields },
      });
    } catch {}
  };

  const handleDelete = id => {
    const event = events.find(e => e.id === id);
    if (event) setEventToDelete(event);
  };

  const confirmDeleteEvent = async () => {
    if (!eventToDelete) return;
    const { id } = eventToDelete;
    setEvents(prev => prev.filter(e => e.id !== id));
    showNotif("Event deleted", "warning");
    setEventToDelete(null);
    try {
      await recordAuditLog({
        actor: currentUser,
        action: "event_deleted",
        target: id,
        source: "events",
        metadata: { eventId: id },
      });
    } catch {}
  };

  const handleActivate = async id => {
    setEvents(prev => prev.map(e => ({ ...e, status: e.id === id ? "Active" : e.status === "Active" ? "Completed" : e.status })));
    showNotif("Event activated");
    try {
      await recordAuditLog({
        actor: currentUser,
        action: "event_activated",
        target: id,
        source: "events",
        metadata: { eventId: id },
      });
    } catch {}
  };

  const handleComplete = async id => {
    const enteredPin = window.prompt("Enter the 6-digit PIN to complete this event:");
    if (enteredPin === null) return;
    if (!/^\d{6}$/.test(enteredPin.trim()) || enteredPin.trim() !== String(completionPin || "")) {
      showNotif("Incorrect PIN. Event was not completed.", "error");
      return;
    }
    setEvents(prev => prev.map(e => e.id === id ? { ...e, status: "Completed" } : e));
    showNotif("Event marked complete");
    try {
      await recordAuditLog({
        actor: currentUser,
        action: "event_completed",
        target: id,
        source: "events",
        metadata: { eventId: id },
      });
    } catch {}
  };

  const filteredEvents = events.filter(ev =>
    ev.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    ev.type.toLowerCase().includes(searchQuery.toLowerCase()) ||
    ev.date.includes(searchQuery) ||
    ev.status.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const sortedEvents = [...filteredEvents].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (a.time || "").localeCompare(b.time || "");
  });

  const getWeekLabel = (dateString) => {
    const date = new Date(dateString);
    const weekNumber = Math.floor((date.getDate() - 1) / 7) + 1;
    return `Week ${weekNumber}`;
  };

  const groupedEvents = sortedEvents.reduce((acc, ev) => {
    const date = new Date(ev.date);
    if (Number.isNaN(date.getTime())) return acc;

    const year = date.getFullYear();
    const monthNumber = date.getMonth();
    const monthName = date.toLocaleString(undefined, { month: "long" });
    const weekLabel = getWeekLabel(ev.date);
    const monthKey = `${year}-${monthNumber}`;

    acc[year] = acc[year] || {};
    acc[year][monthKey] = acc[year][monthKey] || { monthName, monthNumber, year, monthKey, weeks: {} };
    acc[year][monthKey].weeks[weekLabel] = acc[year][monthKey].weeks[weekLabel] || [];
    acc[year][monthKey].weeks[weekLabel].push(ev);
    return acc;
  }, {});

  const eventYearSet = new Set();
  sortedEvents.forEach((ev) => {
    const d = new Date(ev.date);
    if (!Number.isNaN(d.getTime())) eventYearSet.add(d.getFullYear());
  });
  const eventYears = [...eventYearSet].sort((a, b) => b - a);

  const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  const renderEventCard = (ev, idx) => (
    <div key={ev.id} className="card" style={{ background: theme.surface, border: `1px solid ${ev.status === "Active" ? theme.success + "50" : theme.border}`, borderTop: `8px solid ${ev.status === "Active" ? theme.success : theme.accent}`, borderRadius: 13, padding: 18, animationDelay: `${idx * .07}s` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 12 }}>
        <div style={{ width: 40, height: 40, borderRadius: 9, background: `${theme.accent}18`, display: "flex", alignItems: "center", justifyContent: "center", color: theme.accent }}>
          <Icon name="events" size={20} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className={`badge tag-${ev.status.toLowerCase()}`}>{ev.status}</span>
          {canManageChurchData(currentUser.role) && (
            <button
              className="btn"
              type="button"
              onClick={() => openEdit(ev)}
              title="Edit event"
              style={{
                background: theme.surface2,
                color: theme.textMuted,
                padding: "6px 8px",
                borderRadius: 8,
                border: `1px solid ${theme.border}`,
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              <Icon name="edit" size={14} />
            </button>
          )}
        </div>
      </div>
      <div style={{ fontWeight: 700, fontSize: 16, letterSpacing: "-.01em" }}>{ev.name}</div>
      <div style={{ fontSize: 12, color: theme.textMuted, marginTop: 3 }}>{ev.type}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 10, padding: "8px 10px", background: theme.surface2, border: `1px solid ${theme.border}`, borderRadius: 9, color: theme.textMuted, fontSize: 12 }}>
        <Icon name="events" size={14} />
        <span>{ev.date}{ev.time ? ` • ${ev.time}` : ""}</span>
      </div>
      {ev.status === "Completed" && (() => {
        const recs = getAttendanceRecords(ev.id);
        const leaders = recs.filter(r => r.kind === "member" && r.attendanceGroup === "Church Leader").length;
        const attendees = recs.filter(r => r.kind === "member" && r.attendanceGroup !== "Church Leader").length;
        const visitors = recs.filter(r => r.kind === "visitor").length;
        return (
          <div style={{ marginTop: 12, padding: 10, background: theme.surface2, border: `1px solid ${theme.border}`, borderRadius: 10 }}>
            <div style={{ fontSize: 15, color: theme.text, fontWeight: 700, display: "flex", alignItems: "center", gap: 7 }}>
              <Icon name="check" size={17} /> {recs.length} total attendance
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 7, marginTop: 9 }}>
              <div style={{ background: `${theme.accent}12`, borderRadius: 8, padding: "7px 5px", textAlign: "center" }}>
                <div style={{ color: theme.textMuted, fontSize: 10 }}>Leaders</div>
                <div style={{ color: theme.accent, fontSize: 14, fontWeight: 700, marginTop: 2 }}>{leaders}</div>
              </div>
              <div style={{ background: `${theme.success}12`, borderRadius: 8, padding: "7px 5px", textAlign: "center" }}>
                <div style={{ color: theme.textMuted, fontSize: 10 }}>Attendees</div>
                <div style={{ color: theme.success, fontSize: 14, fontWeight: 700, marginTop: 2 }}>{attendees}</div>
              </div>
              <div style={{ background: `${theme.accent2}12`, borderRadius: 8, padding: "7px 5px", textAlign: "center" }}>
                <div style={{ color: theme.textMuted, fontSize: 10 }}>Visitors</div>
                <div style={{ color: theme.accent2, fontSize: 14, fontWeight: 700, marginTop: 2 }}>{visitors}</div>
              </div>
            </div>
          </div>
        );
      })()}
      {canManageChurchData(currentUser.role) && (
        <div style={{ display: "flex", gap: 7, marginTop: 16, paddingTop: 12, borderTop: `1px solid ${theme.border}` }}>
          {ev.status === "Upcoming" && <button className="btn" onClick={() => handleActivate(ev.id)} style={{ flex: 1, background: `${theme.success}15`, color: theme.success, padding: "6px", borderRadius: 7, fontSize: 12, fontWeight: 500 }}>Activate</button>}
          {ev.status === "Active" && <button className="btn" onClick={() => handleComplete(ev.id)} style={{ flex: 1, background: `${theme.accent2}15`, color: theme.accent2, padding: "6px", borderRadius: 7, fontSize: 12, fontWeight: 500 }}>Complete</button>}
          {ev.status === "Completed" && <button className="btn" onClick={() => openAttendanceModal(ev)} style={{ flex: 1, background: `${theme.accent}15`, color: theme.accent, padding: "6px", borderRadius: 7, fontSize: 12, fontWeight: 500 }}>View Attendance</button>}
          {ev.status !== "Active" && <button className="btn" onClick={() => handleDelete(ev.id)} style={{ background: `${theme.danger}15`, color: theme.danger, padding: "6px 10px", borderRadius: 7 }}><Icon name="trash" size={14} /></button>}
        </div>
      )}
    </div>
  );

  const orderedWeeksAsc = (weeks) => Object.entries(weeks).sort((a, b) => {
    const weekA = Number(a[0].replace(/[^0-9]/g, "")) || 0;
    const weekB = Number(b[0].replace(/[^0-9]/g, "")) || 0;
    return weekA - weekB;
  });

  const countEventsInMonth = (year, monthIndex) => {
    const key = `${year}-${monthIndex}`;
    const monthGroup = groupedEvents[year]?.[key];
    if (!monthGroup) return 0;
    return Object.values(monthGroup.weeks).reduce((sum, weekEvents) => sum + weekEvents.length, 0);
  };

  const renderCalendarBody = () => {
    if (sortedEvents.length === 0) {
      return (
        <div style={{ padding: 22, borderRadius: 16, background: theme.surface2, border: `1px solid ${theme.border}`, color: theme.textMuted, textAlign: "center" }}>
          No events found.
        </div>
      );
    }

    const monthKey = `${selectedYear}-${selectedMonth}`;
    const monthGroup = groupedEvents[selectedYear]?.[monthKey];
    const monthLong = new Date(selectedYear, selectedMonth, 1).toLocaleString(undefined, { month: "long" });

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14, width: "100%", minWidth: 0, alignSelf: "stretch" }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
            padding: "6px 12px",
            borderRadius: 10,
            background: theme.surface2,
            border: `1px solid ${theme.border}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button
              type="button"
              className="btn"
              aria-label="Previous year"
              disabled={selectedYear <= 1970}
              onClick={() => setSelectedYear((y) => y - 1)}
              style={{
                padding: "4px 8px",
                borderRadius: 8,
                border: `1px solid ${theme.border}`,
                background: theme.surface,
                color: theme.text,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                opacity: selectedYear <= 1970 ? 0.4 : 1,
                cursor: selectedYear <= 1970 ? "not-allowed" : "pointer",
              }}
            >
              <Icon name="back" size={17} />
            </button>
            <div style={{ fontSize: 14, fontWeight: 700, letterSpacing: "0.02em", minWidth: 92, textAlign: "center", lineHeight: 1.2 }}>
              Year {selectedYear}
            </div>
            <button
              type="button"
              className="btn"
              aria-label="Next year"
              disabled={selectedYear >= 2100}
              onClick={() => setSelectedYear((y) => y + 1)}
              style={{
                padding: "4px 8px",
                borderRadius: 8,
                border: `1px solid ${theme.border}`,
                background: theme.surface,
                color: theme.text,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                opacity: selectedYear >= 2100 ? 0.4 : 1,
                cursor: selectedYear >= 2100 ? "not-allowed" : "pointer",
              }}
            >
              <span style={{ display: "inline-flex", transform: "scaleX(-1)" }}>
                <Icon name="back" size={17} />
              </span>
            </button>
          </div>
          {eventYears.length > 1 && (
            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
              {eventYears.map((y) => (
                <button
                  key={y}
                  type="button"
                  className="btn"
                  onClick={() => setSelectedYear(y)}
                  style={{
                    padding: "4px 10px",
                    borderRadius: 7,
                    fontSize: 11,
                    fontWeight: 600,
                    border: `1px solid ${y === selectedYear ? theme.accent : theme.border}`,
                    background: y === selectedYear ? `${theme.accent}22` : theme.surface,
                    color: y === selectedYear ? theme.accent : theme.textMuted,
                  }}
                >
                  {y}
                </button>
              ))}
            </div>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Select month"
          style={{
            display: "flex",
            width: "100%",
            flexWrap: "nowrap",
            gap: 5,
            padding: "2px 0",
            boxSizing: "border-box",
          }}
        >
          {MONTH_SHORT.map((label, monthIndex) => {
            const count = countEventsInMonth(selectedYear, monthIndex);
            const isActive = selectedMonth === monthIndex;
            return (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedMonth(monthIndex)}
                className="btn"
                style={{
                  flex: "1 1 0",
                  minWidth: 0,
                  padding: "5px 4px",
                  borderRadius: 8,
                  fontSize: "clamp(13px, 1.45vw, 16px)",
                  fontWeight: 600,
                  border: `1px solid ${isActive ? theme.accent : theme.border}`,
                  background: isActive ? theme.accent : theme.surface,
                  color: isActive ? "#fff" : theme.text,
                  boxShadow: isActive ? `0 2px 8px ${theme.accent}40` : "none",
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 3,
                  flexWrap: "nowrap",
                  lineHeight: 1.15,
                  textAlign: "center",
                  whiteSpace: "nowrap",
                }}
              >
                <span>{label}</span>
                {count > 0 && (
                  <span style={{ opacity: isActive ? 0.95 : 0.65, fontWeight: 500, fontSize: "0.82em" }}>({count})</span>
                )}
              </button>
            );
          })}
        </div>

        {!monthGroup || Object.keys(monthGroup.weeks).length === 0 ? (
          <div style={{ padding: 22, borderRadius: 16, background: theme.surface2, border: `1px solid ${theme.border}`, color: theme.textMuted, textAlign: "center" }}>
            No events in {monthLong} {selectedYear}.
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,392px))", justifyContent: "start", alignItems: "start", gap: 22 }}>
            {orderedWeeksAsc(monthGroup.weeks).map(([weekLabel, weekEvents]) => (
              <div key={weekLabel} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    color: theme.textMuted,
                    textTransform: "uppercase",
                    paddingLeft: 2,
                  }}
                >
                  {weekLabel}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  {weekEvents.map((ev, idx) => renderEventCard(ev, idx))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  const getAttendanceRecords = (eventId) => {
    const validMemberIds = new Set(members.map(m => m.id));
    const visitorById = new Map((visitors || []).map(v => [v.id, v]));
    return attendance
      .filter(a => a.eventId === eventId)
      .map(record => {
        const isMember = validMemberIds.has(record.memberId);
        if (isMember) {
          const member = members.find(m => m.id === record.memberId);
          return {
            ...record,
            kind: "member",
            memberName: member?.name || record.memberName || "Unknown",
            memberMinistriy: member?.ministry || "—",
            memberAgeGroup: member?.ageGroup || "—",
            attendanceGroup: member?.attendanceGroup || "Attendee",
            contact: member?.contact || "—",
          };
        }
        const visitor = visitorById.get(record.visitorId);
        return {
          ...record,
          kind: "visitor",
          memberName: visitor?.name || record.memberName || "Unknown",
          memberMinistriy: "Visitor",
          memberAgeGroup: "Visitor",
          attendanceGroup: "Visitor",
          contact: visitor?.contact || "—",
        };
      });
  };

  const openAttendanceModal = (event) => {
    setSelectedEventForAttendance(event);
    setAttendanceSearchQuery("");
    setAttendanceListTab("all");
    setShowAttendanceModal(true);
  };

  const deleteAttendanceRecord = async (recordId) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this attendance record? This cannot be undone."
    );
    if (!confirmed) return;

    setAttendance(prev => prev.filter(a => a.id !== recordId));
    showNotif("Attendance record deleted", "warning");
    try {
      await recordAuditLog({
        actor: currentUser,
        action: "attendance_deleted",
        target: recordId,
        source: "events",
        metadata: { eventId: selectedEventForAttendance?.id, recordId },
      });
    } catch {}
  };

  const getFilteredAttendanceRecords = (eventId, searchTerm, kind) => {
    let records = getAttendanceRecords(eventId);
    if (kind === "visitors" || kind === "visitor") {
      records = records.filter(record => record.kind === "visitor");
    } else if (kind === "leaders") {
      records = records.filter(record => record.kind === "member" && record.attendanceGroup === "Church Leader");
    } else if (kind === "attendees") {
      records = records.filter(record => record.kind === "member" && record.attendanceGroup !== "Church Leader");
    } else if (kind === "all") {
      records = getAttendanceRecords(eventId);
    } else {
      records = records.filter(record => record.kind === "member");
    }
    if (!searchTerm.trim()) return records;
    const q = searchTerm.toLowerCase();
    return records.filter(record =>
      record.memberName.toLowerCase().includes(q)
      || String(record.contact || "").toLowerCase().includes(q)
      || String(record.memberMinistriy || "").toLowerCase().includes(q)
      || String(record.attendanceGroup || "").toLowerCase().includes(q)
    );
  };

  const getAttendanceStatsByAgeGroup = (eventId) => {
    const records = getAttendanceRecords(eventId).filter(record => record.kind === "member");
    const stats = {};
    records.forEach(record => {
      const ageGroup = record.memberAgeGroup || "—";
      stats[ageGroup] = (stats[ageGroup] || 0) + 1;
    });
    return Object.entries(stats).sort((a, b) => {
      if (a[0] === "—") return 1;
      if (b[0] === "—") return -1;
      return a[0].localeCompare(b[0]);
    });
  };

  const selectedAttendanceRecords = selectedEventForAttendance
    ? getAttendanceRecords(selectedEventForAttendance.id)
    : [];
  const selectedVisitorCount = selectedAttendanceRecords.filter(r => r.kind === "visitor").length;
  const selectedLeaderCount = selectedAttendanceRecords.filter(r => r.kind === "member" && r.attendanceGroup === "Church Leader").length;
  const selectedAttendeeCount = selectedAttendanceRecords.filter(r => r.kind === "member" && r.attendanceGroup !== "Church Leader").length;
  const filteredAttendanceRows = selectedEventForAttendance
    ? getFilteredAttendanceRecords(selectedEventForAttendance.id, attendanceSearchQuery, attendanceListTab)
    : [];
  const showingVisitors = attendanceListTab === "visitors";
  const showingAll = attendanceListTab === "all";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 200, position: "relative" }}>
          <div style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: theme.textMuted, pointerEvents: "none" }}><Icon name="search" size={15} /></div>
          <input
            type="text"
            placeholder="Search events..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{ paddingLeft: 34 }}
          />
        </div>
        {canManageChurchData(currentUser.role) && (
          <>
            <button className="btn" onClick={() => setShowTemplates(true)} style={{ background: `${theme.accent2}18`, color: theme.accent2, padding: "8px 16px", borderRadius: 8, fontSize: 13, border: `1px solid ${theme.accent2}30`, display: "flex", alignItems: "center", gap: 6 }}>
              <Icon name="template" size={15} /> Use Template
            </button>
            <button className="btn" onClick={openCreate} style={{ background: theme.accent, color: "white", padding: "8px 16px", borderRadius: 8, fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>
              <Icon name="add" size={15} /> Create Event
            </button>
          </>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 24, width: "100%", minWidth: 0 }}>
        {renderCalendarBody()}
      </div>

      {/* Templates Modal */}
      {showTemplates && (
        <div className="modal-overlay" onClick={() => setShowTemplates(false)}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 16, padding: 26, width: "100%", maxWidth: 440 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>Event Templates</h2>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  className="btn"
                  onClick={openCreateTemplate}
                  style={{
                    background: `${theme.accent}18`,
                    color: theme.accent,
                    padding: "6px 10px",
                    borderRadius: 8,
                    fontSize: 12,
                    border: `1px solid ${theme.accent}35`,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                  }}
                >
                  <Icon name="add" size={13} /> Add Template
                </button>
                <button className="btn" onClick={() => setShowTemplates(false)} style={{ background: "transparent", color: theme.textMuted, padding: 4 }}><Icon name="close" size={18} /></button>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              {templates.map((t, i) => (
                <div key={i} style={{ background: theme.surface2, border: `1px solid ${theme.border}`, borderRadius: 10, padding: "12px 16px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <button onClick={() => applyTemplate(t)} style={{ background: "transparent", border: "none", color: theme.text, textAlign: "left", flex: 1, cursor: "pointer", padding: 0 }}>
                    <div style={{ fontWeight: 500 }}>{t.name}</div>
                    <div style={{ fontSize: 11, color: theme.textMuted, marginTop: 2 }}>{t.type} • {t.time}</div>
                  </button>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className="btn" onClick={() => openEditTemplate(t, i)} title="Edit" style={{ background: "transparent", color: theme.accent, padding: 6, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon name="edit" size={14} />
                    </button>
                    <button className="btn" onClick={() => deleteTemplate(i)} title="Delete" style={{ background: "transparent", color: theme.danger, padding: 6, display: "flex", alignItems: "center", justifyContent: "center" }}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit Template Modal */}
      {showEditTemplate && (
        <div className="modal-overlay" onClick={() => setShowEditTemplate(false)}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 16, padding: 26, width: "100%", maxWidth: 440 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>{editingTemplate === null ? "Add Template" : "Edit Template"}</h2>
              <button className="btn" onClick={() => setShowEditTemplate(false)} style={{ background: "transparent", color: theme.textMuted, padding: 4 }}><Icon name="close" size={18} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
              <div><label>Template Name *</label><input type="text" value={templateForm.name} onChange={e => setTemplateForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Sunday Worship Service" /></div>
              <div>
                <label>Event Type</label>
                <select value={templateForm.type} onChange={e => setTemplateForm(f => ({ ...f, type: e.target.value }))}>
                  {["Weekly Service", "Prayer Meeting", "Youth Ministry", "Children's Church", "Special Event"].map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div><label>Default Time</label><input type="time" value={templateForm.time} onChange={e => setTemplateForm(f => ({ ...f, time: e.target.value }))} /></div>
            </div>
            <div style={{ display: "flex", gap: 9, marginTop: 22, justifyContent: "flex-end" }}>
              <button className="btn" onClick={() => setShowEditTemplate(false)} style={{ background: theme.surface2, color: theme.text, padding: "8px 16px", borderRadius: 8, fontSize: 13 }}>Cancel</button>
              <button className="btn" onClick={handleSaveTemplate} style={{ background: theme.accent, color: "white", padding: "8px 18px", borderRadius: 8, fontSize: 13, fontWeight: 500 }}>
                {editingTemplate === null ? "Add" : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Template Confirmation Modal */}
      {showConfirmDelete && (
        <div className="modal-overlay" onClick={() => setShowConfirmDelete(false)}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 16, padding: 26, width: "100%", maxWidth: 360 }}>
            <div style={{ marginBottom: 20 }}>
              <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Delete Template?</h2>
              <p style={{ fontSize: 13, color: theme.textMuted, margin: "8px 0 0 0" }}>This action cannot be undone.</p>
            </div>
            <div style={{ display: "flex", gap: 9, justifyContent: "flex-end" }}>
              <button className="btn" onClick={() => setShowConfirmDelete(false)} style={{ background: theme.surface2, color: theme.text, padding: "8px 16px", borderRadius: 8, fontSize: 13 }}>Cancel</button>
              <button className="btn" onClick={confirmDeleteTemplate} style={{ background: theme.danger, color: "white", padding: "8px 18px", borderRadius: 8, fontSize: 13, fontWeight: 500 }}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Event Confirmation Modal */}
      {eventToDelete && (
        <div className="modal-overlay" onClick={() => setEventToDelete(null)}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 16, padding: 26, width: "100%", maxWidth: 360 }}>
            <div style={{ marginBottom: 20 }}>
              <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>Delete Event?</h2>
              <p style={{ fontSize: 13, color: theme.textMuted, margin: "8px 0 0 0" }}>
                Delete <strong style={{ color: theme.text }}>{eventToDelete.name}</strong>? This action cannot be undone.
              </p>
            </div>
            <div style={{ display: "flex", gap: 9, justifyContent: "flex-end" }}>
              <button className="btn" onClick={() => setEventToDelete(null)} style={{ background: theme.surface2, color: theme.text, padding: "8px 16px", borderRadius: 8, fontSize: 13 }}>Cancel</button>
              <button className="btn" onClick={confirmDeleteEvent} style={{ background: theme.danger, color: "white", padding: "8px 18px", borderRadius: 8, fontSize: 13, fontWeight: 500 }}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* Create Event Modal */}
      {showModal && (
        <div className="modal-overlay" onClick={() => setShowModal(false)}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 16, padding: 26, width: "100%", maxWidth: 440 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
              <h2 style={{ fontSize: 16, fontWeight: 600 }}>{editEvent ? "Edit Event" : "Create Event"}</h2>
              <button className="btn" onClick={() => setShowModal(false)} style={{ background: "transparent", color: theme.textMuted, padding: 4 }}><Icon name="close" size={18} /></button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 13 }}>
              <div><label>Event Name *</label><input type="text" value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} placeholder="e.g. Sunday Worship Service" /></div>
              <div>
                <label>Event Type</label>
                <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))}>
                  {["Weekly Service", "Prayer Meeting", "Youth Ministry", "Children's Church", "Special Event"].map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div className="responsive-modal-grid" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div><label>Date *</label><input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} /></div>
                <div><label>Time</label><input type="time" value={form.time} onChange={e => setForm(f => ({ ...f, time: e.target.value }))} /></div>
              </div>
              <div>
                <label>Status</label>
                <select value={form.status} onChange={e => setForm(f => ({ ...f, status: e.target.value }))}>
                  {["Upcoming", "Active", "Completed"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
            <div style={{ display: "flex", gap: 9, marginTop: 22, justifyContent: "flex-end" }}>
              <button className="btn" onClick={() => setShowModal(false)} style={{ background: theme.surface2, color: theme.text, padding: "8px 16px", borderRadius: 8, fontSize: 13 }}>Cancel</button>
              <button className="btn" onClick={handleSave} style={{ background: theme.accent, color: "white", padding: "8px 18px", borderRadius: 8, fontSize: 13, fontWeight: 500 }}>{editEvent ? "Save" : "Create"}</button>
            </div>
          </div>
        </div>
      )}

      {/* Attendance Modal */}
      {showAttendanceModal && selectedEventForAttendance && (
        <div className="modal-overlay" onClick={() => setShowAttendanceModal(false)}>
          <div className="modal-box" onClick={e => e.stopPropagation()} style={{ background: theme.surface, border: `1px solid ${theme.border}`, borderRadius: 16, padding: 26, width: "100%", maxWidth: 900, maxHeight: "90vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
              <div>
                <h2 style={{ fontSize: 16, fontWeight: 600, margin: 0 }}>{selectedEventForAttendance.name}</h2>
                <div style={{ fontSize: 12, color: theme.textMuted, marginTop: 4 }}>{selectedEventForAttendance.date} • {selectedEventForAttendance.time}</div>
              </div>
              <button className="btn" onClick={() => setShowAttendanceModal(false)} style={{ background: "transparent", color: theme.textMuted, padding: 4 }}><Icon name="close" size={18} /></button>
            </div>

            {/* Data Integrity Warning & Debug Info */}
            {getAttendanceRecords(selectedEventForAttendance.id).length > 0 && selectedEventForAttendance.status === "Active" && (
              <div style={{ background: `${theme.warning}18`, border: `1px solid ${theme.warning}40`, borderRadius: 10, padding: 12, marginBottom: 16, fontSize: 12, color: theme.warning, display: "flex", gap: 10, alignItems: "flex-start" }}>
                <Icon name="alert" size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>⚠️ Active Event Has Records:</strong> This event is still active but already has {getAttendanceRecords(selectedEventForAttendance.id).length} attendance record(s). Ensure these were legitimately scanned in Kiosk Mode.
                  <div style={{ fontSize: 10, opacity: 0.8, marginTop: 6, fontFamily: "monospace", background: "rgba(0,0,0,0.2)", padding: 6, borderRadius: 4 }}>
                    Event ID: {selectedEventForAttendance.id} | Valid Records: {getAttendanceRecords(selectedEventForAttendance.id).length}
                  </div>
                </div>
              </div>
            )}

            {/* Stats Section */}
            <div style={{ background: theme.surface2, border: `1px solid ${theme.border}`, borderRadius: 10, padding: "10px 12px", marginBottom: 16, display: "flex", gap: 0, flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 90, padding: "0 10px", borderRight: `1px solid ${theme.border}` }}>
                <div style={{ fontSize: 11, color: theme.textMuted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.5px" }}>Total Attendance</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: theme.accent, marginTop: 3 }}>{selectedAttendanceRecords.length}</div>
              </div>
              <div style={{ flex: 1, minWidth: 90, padding: "0 10px", borderRight: `1px solid ${theme.border}` }}>
                <div style={{ fontSize: 11, color: theme.textMuted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.5px" }}>Church Leaders</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: theme.accent, marginTop: 3 }}>{selectedLeaderCount}</div>
              </div>
              <div style={{ flex: 1, minWidth: 90, padding: "0 10px", borderRight: `1px solid ${theme.border}` }}>
                <div style={{ fontSize: 11, color: theme.textMuted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.5px" }}>Attendees</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: theme.success, marginTop: 3 }}>{selectedAttendeeCount}</div>
              </div>
              <div style={{ flex: 1, minWidth: 90, padding: "0 10px", borderRight: `1px solid ${theme.border}` }}>
                <div style={{ fontSize: 11, color: theme.textMuted, textTransform: "uppercase", fontWeight: 700, letterSpacing: "0.5px" }}>Visitors</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: theme.accent2, marginTop: 3 }}>{selectedVisitorCount}</div>
              </div>
              {getAttendanceStatsByAgeGroup(selectedEventForAttendance.id).map(([ageGroup, count], idx, arr) => (
                <div key={ageGroup} style={{ flex: 1, minWidth: 90, padding: "0 10px", borderRight: idx === arr.length - 1 ? "none" : `1px solid ${theme.border}` }}>
                  <div style={{ fontSize: 10, color: theme.textMuted, textTransform: "uppercase", fontWeight: 600, letterSpacing: "0.5px" }}>{ageGroup}</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: theme.accent2, marginTop: 3 }}>{count}</div>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              {[
                { id: "all", label: `All Attendance (${selectedAttendanceRecords.length})` },
                { id: "leaders", label: `Leaders (${selectedLeaderCount})` },
                { id: "attendees", label: `Attendees (${selectedAttendeeCount})` },
                { id: "visitors", label: `Visitors (${selectedVisitorCount})` },
              ].map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  className="btn"
                  onClick={() => { setAttendanceListTab(tab.id); setAttendanceSearchQuery(""); }}
                  style={{
                    padding: "7px 14px",
                    borderRadius: 8,
                    fontSize: 12,
                    fontWeight: 600,
                    border: `1px solid ${attendanceListTab === tab.id ? theme.accent : theme.border}`,
                    background: attendanceListTab === tab.id ? `${theme.accent}18` : theme.surface2,
                    color: attendanceListTab === tab.id ? theme.accent : theme.textMuted,
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search Bar */}
            <div style={{ position: "relative", marginBottom: 16 }}>
              <div style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: theme.textMuted, pointerEvents: "none" }}><Icon name="search" size={15} /></div>
              <input
                type="text"
                placeholder={showingVisitors ? "Search visitor..." : attendanceListTab === "leaders" ? "Search church leader..." : attendanceListTab === "attendees" ? "Search attendee..." : showingAll ? "Search all attendance..." : "Search member..."}
                value={attendanceSearchQuery}
                onChange={e => setAttendanceSearchQuery(e.target.value)}
                style={{ width: "100%", paddingLeft: 38 }}
              />
            </div>

            {/* Attendance Table */}
            <div style={{ overflowX: "auto", overflowY: "auto", flex: 1, minHeight: 0 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead>
                  <tr style={{ borderBottom: `1px solid ${theme.border}` }}>
                    <th style={{ padding: "12px 0", textAlign: "left", color: theme.textMuted, fontWeight: 600, fontSize: 11, textTransform: "uppercase" }}>#</th>
                    <th style={{ padding: "12px 8px", textAlign: "left", color: theme.textMuted, fontWeight: 600, fontSize: 11, textTransform: "uppercase" }}>{showingVisitors ? "Visitor" : showingAll ? "Name" : "Member"}</th>
                    <th style={{ padding: "12px 8px", textAlign: "left", color: theme.textMuted, fontWeight: 600, fontSize: 11, textTransform: "uppercase" }}>{showingVisitors ? "Contact" : "Ministry"}</th>
                    {!showingVisitors && <th style={{ padding: "12px 8px", textAlign: "left", color: theme.textMuted, fontWeight: 600, fontSize: 11, textTransform: "uppercase" }}>Attendance Group</th>}
                    <th style={{ padding: "12px 8px", textAlign: "left", color: theme.textMuted, fontWeight: 600, fontSize: 11, textTransform: "uppercase" }}>Check-in</th>
                    <th style={{ padding: "12px 8px", textAlign: "left", color: theme.textMuted, fontWeight: 600, fontSize: 11, textTransform: "uppercase" }}>Status</th>
                    {canManageChurchData(currentUser.role) && <th style={{ padding: "12px 8px", textAlign: "center", color: theme.textMuted, fontWeight: 600, fontSize: 11, textTransform: "uppercase" }}>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredAttendanceRows.map((record, idx) => (
                    <tr key={record.id} style={{ borderBottom: `1px solid ${theme.border}` }}>
                      <td style={{ padding: "12px 0", color: theme.textMuted }}>{idx + 1}</td>
                      <td style={{ padding: "12px 8px", fontWeight: 500, color: theme.text }}>{record.memberName}</td>
                      <td style={{ padding: "12px 8px", color: theme.textMuted, fontSize: 12 }}>{showingVisitors ? (record.contact || "—") : record.memberMinistriy}</td>
                      {!showingVisitors && <td style={{ padding: "12px 8px" }}><span style={{ background: `${record.attendanceGroup === "Church Leader" ? theme.accent : theme.success}18`, color: record.attendanceGroup === "Church Leader" ? theme.accent : theme.success, padding: "4px 8px", borderRadius: 6, fontSize: 11, fontWeight: 600 }}>{record.attendanceGroup}</span></td>}
                      <td style={{ padding: "12px 8px", color: theme.success, fontWeight: 500 }}>{record.timestamp ? new Date(record.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}</td>
                      <td style={{ padding: "12px 8px" }}><span style={{ background: `${theme.success}18`, color: theme.success, padding: "4px 8px", borderRadius: 6, fontSize: 11, fontWeight: 500 }}>Present</span></td>
                      {canManageChurchData(currentUser.role) && (
                        <td style={{ padding: "12px 8px", textAlign: "center" }}>
                          <button
                            className="btn"
                            onClick={() => deleteAttendanceRecord(record.id)}
                            title="Delete record"
                            style={{
                              background: "transparent",
                              color: theme.danger,
                              padding: "4px 6px",
                              borderRadius: 4,
                              border: "none",
                              cursor: "pointer",
                              fontSize: 12,
                            }}
                          >
                            <Icon name="trash" size={14} />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {filteredAttendanceRows.length === 0 && (
                <div style={{ padding: 20, textAlign: "center", color: theme.textMuted }}>
                  {showingVisitors ? "No visitor attendance records found" : "No attendance records found"}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default EventsView;
