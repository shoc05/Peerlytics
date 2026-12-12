// One course: header (code, title, lecturer) and the Overview, Assignments, Groups, Members
// and Grades tabs. Only rendered when the course API is available (see ./courseApi.js).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { formatDateTime } from '../utils/workspaceHelpers';
import { COURSE_TABS, parseCourseTab, tabIndexAfterKey } from './tabs';
import { RUBRIC_CRITERIA } from './rubric';
import { errorText } from './viewState';
import { bannerStyle } from './courseTheme';
import { groupOf } from './courseList';
import { AnnouncementForm, AssignmentForm } from './CourseForms';
import AssignmentPlaces from './AssignmentPlaces';
import GroupPicker from './GroupPicker';

const capitalise = (s) => s[0].toUpperCase() + s.slice(1);

function Empty({ ui, children }) {
  return <p className={`m-0 text-sm ${ui.sub}`}>{children}</p>;
}

function Overview({ course, t, ui, isLecturer, onPost }) {
  const announcements = course.announcements || [];
  return (
    <div className="grid gap-5">
      <section aria-labelledby="course-description" className={ui.card}>
        <h2 id="course-description" className="m-0 mb-2 text-base font-bold">{t('description')}</h2>
        {course.description
          ? <p className="m-0 text-sm whitespace-pre-wrap">{course.description}</p>
          : <Empty ui={ui}>{t('noDescription')}</Empty>}
      </section>
      <section aria-labelledby="course-announcements" className={ui.card}>
        <h2 id="course-announcements" className="m-0 mb-3 text-base font-bold">{t('announcements')}</h2>
        {isLecturer && <div className={`pb-4 mb-4 border-b ${ui.divider}`}><AnnouncementForm t={t} ui={ui} onSubmit={onPost} /></div>}
        {announcements.length === 0
          ? <Empty ui={ui}>{t('noAnnouncements')}</Empty>
          : (
            <ul className="m-0 p-0 list-none grid gap-3">
              {announcements.map((a) => (
                <li key={a.id} className={`border-l-4 border-l-brand-500 pl-3`}>
                  <p className="m-0 text-sm whitespace-pre-wrap">{a.body}</p>
                  <p className={`m-0 mt-1 text-xs ${ui.sub}`}>
                    {t('postedBy', { name: a.authorName || t('lecturer'), date: formatDateTime(a.createdAt) })}
                  </p>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}

function AssignmentCard({ a, course, t, ui, uid, isLecturer, actions, onOpenWorkspace, pushToast }) {
  const closed = Date.parse(a.deadline) <= Date.now();
  const mine = isLecturer ? null : groupOf(course, a.id, uid);
  const groups = (course.groups || []).filter((g) => g.assignmentId === a.id);
  return (
    <li className={ui.card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-base font-bold">
          {a.title}
          {a.individual && <span className={`ml-2 align-middle text-[11px] font-semibold rounded-full px-2 py-0.5 ${ui.pill}`}>{t('individualPill')}</span>}
        </h2>
        <span className={`text-xs font-semibold ${closed ? ui.error : ui.sub}`}>
          {closed ? `${t('closed')} · ` : ''}{t('due', { date: formatDateTime(a.deadline) })}
        </span>
      </div>
      <p className="m-0 mt-2 text-sm whitespace-pre-wrap break-words">{a.brief}</p>
      <p className={`m-0 mt-2 text-xs ${ui.sub}`}>
        {RUBRIC_CRITERIA.map((k) => `${t(`criterion${capitalise(k)}`)} ${Math.round((a.rubric[k] ?? 0) * 100)}%`).join(' · ')}
      </p>
      {mine && (
        <div className={`mt-3 pt-3 border-t flex flex-wrap items-center justify-between gap-2 ${ui.divider}`}>
          <span className="text-sm font-semibold">{a.individual ? t('yourWork') : t('yourGroup', { name: mine.name })}</span>
          <button type="button" className={ui.primaryBtn} onClick={() => onOpenWorkspace(mine.id)}>{t('openWorkspace')}</button>
        </div>
      )}
      {!isLecturer && !mine && !closed && (
        <div className={`mt-3 pt-3 border-t ${ui.divider}`}>
          <GroupPicker assignment={a} groups={groups} t={t} ui={ui} onJoin={(groupId) => actions.join(a.id, groupId)} />
        </div>
      )}
      {isLecturer && (
        <AssignmentPlaces
          assignment={a}
          groups={groups}
          closed={closed}
          t={t}
          ui={ui}
          onUpdate={(body) => actions.update(a.id, body)}
          onAddGroup={() => actions.addGroup(a.id)}
          pushToast={pushToast}
        />
      )}
    </li>
  );
}

function Assignments({ course, t, ui, uid, isLecturer, onCreate, actions, onOpenWorkspace, pushToast }) {
  const assignments = course.assignments || [];
  return (
    <div className="grid gap-5">
      {isLecturer && <section className={ui.card}><AssignmentForm t={t} ui={ui} onSubmit={onCreate} /></section>}
      {assignments.length === 0
        ? <section className={ui.card}><Empty ui={ui}>{t('noAssignments')}</Empty></section>
        : (
          <ul className="m-0 p-0 list-none grid gap-4" aria-label={t('tabAssignments')}>
            {assignments.map((a) => (
              <AssignmentCard key={a.id} a={a} course={course} t={t} ui={ui} uid={uid} isLecturer={isLecturer} actions={actions} onOpenWorkspace={onOpenWorkspace} pushToast={pushToast} />
            ))}
          </ul>
        )}
    </div>
  );
}

function GroupCard({ g, others, t, ui, uid, isLecturer, onMove, onOpenWorkspace }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const move = async (member, value) => {
    setBusy(true);
    setError(null);
    try {
      await onMove(member, value === 'out' ? null : value);
    } catch (err) {
      setError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className={ui.card}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-bold break-words">{g.name}</span>
        {g.status === 'submitted' && <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${ui.pill}`}>{t('submittedPill')}</span>}
      </div>
      <div className={`text-xs mt-1 ${ui.sub}`}>{t('groupFor', { title: g.assignmentTitle })}</div>
      {g.members.length === 0 && <div className={`text-xs mt-2 ${ui.sub}`}>{t('nobodyYet')}</div>}
      <ul className="m-0 mt-2 p-0 list-none grid gap-1">
        {g.members.map((m) => (
          <li key={m.uid} className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate">{m.name}</span>
            {isLecturer && g.status === 'open' && !g.individual && (
              <select
                aria-label={t('moveTo', { name: m.name })}
                className={`${ui.input} !w-auto !py-1 !text-xs`}
                value=""
                disabled={busy}
                onChange={(e) => move(m, e.target.value)}
              >
                <option value="">{t('moveChoose')}</option>
                {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                <option value="out">{t('moveOut')}</option>
              </select>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className={`m-0 mt-2 text-xs font-medium ${ui.error}`}>{error}</p>}
      {g.members.some((m) => m.uid === uid) && (
        <button type="button" className={`${ui.ghostBtn} mt-3`} onClick={() => onOpenWorkspace(g.id)}>{t('openWorkspace')}</button>
      )}
    </li>
  );
}

function Groups({ course, t, ui, uid, isLecturer, actions, onOpenWorkspace }) {
  const groups = course.groups || [];
  if (groups.length === 0) return <section className={ui.card}><Empty ui={ui}>{t('noGroups')}</Empty></section>;
  const sizes = new Map((course.assignments || []).map((a) => [a.id, a.groupSize]));
  return (
    <ul className="m-0 p-0 list-none grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {groups.map((g) => (
        <GroupCard
          key={g.id}
          g={g}
          // Groups of the same assignment that still have a place.
          others={groups.filter((o) => o.assignmentId === g.assignmentId && o.id !== g.id && o.status === 'open' && o.members.length < sizes.get(o.assignmentId))}
          t={t}
          ui={ui}
          uid={uid}
          isLecturer={isLecturer}
          onMove={(member, groupId) => actions.move(g.assignmentId, member, groupId)}
          onOpenWorkspace={onOpenWorkspace}
        />
      ))}
    </ul>
  );
}

function Members({ course, t, ui }) {
  const members = course.members || [];
  if (members.length === 0) return <section className={ui.card}><Empty ui={ui}>{t('noMembers')}</Empty></section>;
  return (
    <section className={ui.card} aria-label={t('tabMembers')}>
      <ul className="m-0 p-0 list-none grid gap-2">
        {members.map((m) => (
          <li key={m.uid} className="flex items-center justify-between gap-3 text-sm">
            <span className="truncate">{m.name}</span>
            <span className={`text-[11px] font-semibold rounded-full px-2 py-0.5 ${ui.pill}`}>
              {m.role === 'lecturer' ? t('roleLecturer') : t('roleStudent')}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Grades({ course, t, ui }) {
  const grades = course.grades || [];
  if (grades.length === 0) return <section className={ui.card}><Empty ui={ui}>{t('noGrades')}</Empty></section>;
  const th = `text-left text-xs font-semibold py-2 pr-3 ${ui.sub}`;
  return (
    <section className={`${ui.card} overflow-x-auto`} aria-label={t('tabGrades')}>
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className={`border-b ${ui.divider}`}>
            <th scope="col" className={th}>{t('colStudent')}</th>
            <th scope="col" className={th}>{t('colAssignment')}</th>
            <th scope="col" className={`${th} text-right pr-0`}>{t('colGrade')}</th>
          </tr>
        </thead>
        <tbody>
          {grades.map((g) => (
            <tr key={g.id} className={`border-b last:border-b-0 ${ui.divider}`}>
              <td className="py-2 pr-3">{g.studentName}</td>
              <td className="py-2 pr-3">{g.assignmentTitle}</td>
              <td className="py-2 text-right tabular-nums">
                {typeof g.grade === 'number' ? t('gradeOutOf', { grade: g.grade.toFixed(1) }) : t('notGraded')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const PANELS = { overview: Overview, assignments: Assignments, groups: Groups, members: Members, grades: Grades };

export default function CoursePage({ api, courseId, t, ui, uid, isLecturer, onBack, onOpenWorkspace = () => {}, pushToast }) {
  const [course, setCourse] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(() => parseCourseTab());
  const tabRefs = useRef([]);

  const load = useCallback(async () => {
    setError(null);
    try {
      setCourse(await api.getCourse(courseId));
    } catch (err) {
      setError(err);
    }
  }, [api, courseId]);

  useEffect(() => { load(); }, [load]);

  const onTabKey = (e) => {
    const next = tabIndexAfterKey(COURSE_TABS.indexOf(tab), e.key);
    if (next === null) return;
    e.preventDefault();
    setTab(COURSE_TABS[next]);
    tabRefs.current[next]?.focus();
  };

  const onPost = async (body) => {
    const announcement = await api.postAnnouncement(courseId, body);
    setCourse((c) => ({ ...c, announcements: [announcement, ...(c.announcements || [])] }));
    pushToast(t('posted'));
  };

  const onCreate = async (body) => {
    await api.createAssignment(courseId, body);
    await load(); // its groups come with it
    pushToast(t('assignmentCreated'));
  };

  const actions = {
    update: async (assignmentId, body) => {
      const next = await api.updateAssignment(assignmentId, body);
      setCourse((c) => ({ ...c, assignments: c.assignments.map((a) => (a.id === next.id ? next : a)) }));
    },
    addGroup: async (assignmentId) => {
      const group = await api.addGroup(assignmentId);
      setCourse((c) => ({ ...c, groups: [...c.groups, group] }));
      pushToast(t('groupAdded', { name: group.name }));
    },
    join: async (assignmentId, groupId) => {
      try {
        const group = await api.joinGroup(assignmentId, groupId ? { groupId } : {});
        pushToast(group.individual ? t('ownWorkStarted') : t('joinedGroup', { name: group.name }));
      } finally {
        await load(); // also after "full", so the places shown are right
      }
    },
    move: async (assignmentId, member, groupId) => {
      await api.moveStudent(assignmentId, member.uid, groupId);
      pushToast(t('moved', { name: member.name }));
      await load();
    },
  };

  const backButton = (
    <button type="button" onClick={onBack} className={`${ui.ghostBtn} mb-4`}>
      <span aria-hidden="true">←</span> {t('back')}
    </button>
  );

  if (error) {
    return (
      <div className={`p-4 sm:p-8 overflow-auto ${ui.txt}`}>
        {backButton}
        <div role="alert" className={`${ui.card} grid gap-3`}>
          <p className={`m-0 text-sm font-medium ${ui.error}`}>{errorText(t, error)}</p>
          <div><button type="button" onClick={load} className={ui.ghostBtn}>{t('retry')}</button></div>
        </div>
      </div>
    );
  }

  if (!course) {
    return <div role="status" className={`p-8 text-sm ${ui.sub}`}>{t('loading')}</div>;
  }

  const Panel = PANELS[tab];
  return (
    <div className={`p-4 sm:p-8 overflow-auto ${ui.txt}`}>
      {backButton}
      <header className="mb-5 rounded-xl px-5 py-5 text-white" style={bannerStyle(course.code)}>
        <span className="inline-block text-[11px] font-bold uppercase tracking-[0.06em] rounded-full px-2.5 py-0.5 bg-black/35">
          {course.code} · {course.className}
        </span>
        <h1 className="m-0 mt-2 text-[22px] sm:text-[26px] font-bold tracking-tight break-words">{course.title}</h1>
        <p className="m-0 mt-1 text-[13px]">
          {t('lecturer')}: {course.lecturerName || t('noLecturer')}
        </p>
      </header>

      <div
        role="tablist"
        aria-label={t('tabsLabel')}
        className={`flex gap-1 border rounded-xl p-1 mb-5 overflow-x-auto max-w-full w-fit ${ui.tabBar}`}
      >
        {COURSE_TABS.map((id, i) => {
          const selected = tab === id;
          return (
            <button
              key={id}
              ref={(el) => { tabRefs.current[i] = el; }}
              type="button"
              role="tab"
              id={`course-tab-${id}`}
              aria-selected={selected}
              aria-controls={`course-panel-${id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(id)}
              onKeyDown={onTabKey}
              className={`px-4 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition active:scale-95 ${ui.focus} ${
                selected ? 'bg-brand-gradient text-white shadow-soft' : `${ui.sub} hover:text-current`
              }`}
            >
              {t(`tab${capitalise(id)}`)}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`course-panel-${tab}`} aria-labelledby={`course-tab-${tab}`} tabIndex={0} className={`rounded-xl ${ui.focus}`}>
        <Panel course={course} t={t} ui={ui} uid={uid} isLecturer={isLecturer} onPost={onPost} onCreate={onCreate} actions={actions} onOpenWorkspace={onOpenWorkspace} pushToast={pushToast} />
      </div>
    </div>
  );
}
