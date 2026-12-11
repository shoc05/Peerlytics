// Module forms. Each one calls a courseApi method passed in as `onSubmit` and shows field errors
// next to the field and API errors under the form.
import React, { useId, useState } from 'react';
import { buildDeadline } from './deadline';
import { RUBRIC_CRITERIA, rubricFromPercents, toPercentInputs } from './rubric';
import { Field, FormFooter, describe, useSubmit } from './formParts';

const capitalise = (s) => s[0].toUpperCase() + s.slice(1);

export function CreateCourseForm({ t, ui, classes, onSubmit }) {
  const id = useId();
  const [values, setValues] = useState({ classId: '', code: '', title: '', description: '' });
  const [errors, setErrors] = useState({});
  const { busy, formError, run } = useSubmit(t);
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));
  // The chosen class may have just been left or deleted; with one class there is nothing to choose.
  const classId = classes.some((c) => c.id === values.classId) ? values.classId : classes.length === 1 ? classes[0].id : '';

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!classId) next.classId = t('fieldRequired');
    if (values.code.trim().length < 2) next.code = t('fieldRequired');
    if (values.title.trim().length < 2) next.title = t('fieldRequired');
    setErrors(next);
    if (Object.keys(next).length) return;
    const body = { classId, code: values.code.trim(), title: values.title.trim(), description: values.description.trim() };
    if (await run(() => onSubmit(body))) setValues({ classId, code: '', title: '', description: '' });
  };

  if (classes.length === 0) {
    return (
      <>
        <h2 className="m-0 mb-1 text-base font-bold">{t('createCourse')}</h2>
        <p className={`m-0 text-sm ${ui.sub}`}>{t('needClassFirst')}</p>
      </>
    );
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-3">
      <h2 className="m-0 text-base font-bold">{t('createCourse')}</h2>
      <Field id={`${id}-class`} label={t('classLabel')} error={errors.classId} ui={ui}>
        <select {...describe(`${id}-class`, { error: errors.classId })} className={ui.input} value={classId} onChange={set('classId')}>
          {classes.length > 1 && <option value="">—</option>}
          {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </Field>
      <Field id={`${id}-code`} label={t('courseCode')} error={errors.code} ui={ui}>
        <input {...describe(`${id}-code`, { error: errors.code })} className={`${ui.input} uppercase`} value={values.code} onChange={set('code')} maxLength={20} autoComplete="off" />
      </Field>
      <Field id={`${id}-title`} label={t('courseTitle')} error={errors.title} ui={ui}>
        <input {...describe(`${id}-title`, { error: errors.title })} className={ui.input} value={values.title} onChange={set('title')} maxLength={200} autoComplete="off" />
      </Field>
      <Field id={`${id}-desc`} label={t('courseDescription')} ui={ui}>
        <textarea {...describe(`${id}-desc`)} className={ui.input} rows={3} value={values.description} onChange={set('description')} maxLength={5000} />
      </Field>
      <FormFooter ui={ui} busy={busy} label={t('createButton')} busyLabel={t('creating')} formError={formError} />
    </form>
  );
}

export function AnnouncementForm({ t, ui, onSubmit }) {
  const id = useId();
  const [body, setBody] = useState('');
  const [error, setError] = useState(null);
  const { busy, formError, run } = useSubmit(t);

  const submit = async (e) => {
    e.preventDefault();
    const problem = body.trim() ? null : t('fieldRequired');
    setError(problem);
    if (problem) return;
    if (await run(() => onSubmit({ body: body.trim() }))) setBody('');
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3">
      <Field id={`${id}-body`} label={t('announcementLabel')} error={error} ui={ui}>
        <textarea {...describe(`${id}-body`, { error })} className={ui.input} rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} />
      </Field>
      <FormFooter ui={ui} busy={busy} label={t('postAnnouncement')} busyLabel={t('posting')} formError={formError} />
    </form>
  );
}

export function AssignmentForm({ t, ui, onSubmit }) {
  const id = useId();
  const empty = () => ({ title: '', brief: '', date: '', time: '', weights: toPercentInputs() });
  const [values, setValues] = useState(empty);
  const [errors, setErrors] = useState({});
  const { busy, formError, run } = useSubmit(t);
  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));
  const setWeight = (key) => (e) => setValues((v) => ({ ...v, weights: { ...v.weights, [key]: e.target.value } }));
  const { total } = rubricFromPercents(values.weights);

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (values.title.trim().length < 2) next.title = t('fieldRequired');
    if (!values.brief.trim()) next.brief = t('fieldRequired');
    const { deadline, error } = buildDeadline(values.date, values.time);
    if (error === 'timeInvalid') next.time = t(error);
    else if (error) next.date = t(error);
    const { rubric, errors: rubricErrors } = rubricFromPercents(values.weights);
    for (const [k, v] of Object.entries(rubricErrors)) next[k] = t(v);
    setErrors(next);
    if (Object.keys(next).length) return;
    const body = { title: values.title.trim(), brief: values.brief.trim(), deadline: deadline.toISOString(), rubric };
    if (await run(() => onSubmit(body))) setValues(empty());
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3">
      <h3 className="m-0 text-sm font-bold">{t('newAssignment')}</h3>
      <Field id={`${id}-title`} label={t('assignmentTitle')} error={errors.title} ui={ui}>
        <input {...describe(`${id}-title`, { error: errors.title })} className={ui.input} value={values.title} onChange={set('title')} maxLength={200} />
      </Field>
      <Field id={`${id}-brief`} label={t('instructions')} error={errors.brief} ui={ui}>
        <textarea {...describe(`${id}-brief`, { error: errors.brief })} className={ui.input} rows={4} value={values.brief} onChange={set('brief')} maxLength={20000} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${id}-date`} label={t('deadlineDate')} error={errors.date} ui={ui}>
          <input {...describe(`${id}-date`, { error: errors.date })} className={ui.input} value={values.date} onChange={set('date')} placeholder="dd/mm/yyyy" inputMode="numeric" autoComplete="off" maxLength={10} />
        </Field>
        <Field id={`${id}-time`} label={t('deadlineTime')} error={errors.time} ui={ui}>
          <input {...describe(`${id}-time`, { error: errors.time })} className={ui.input} value={values.time} onChange={set('time')} placeholder="hh:mm" inputMode="numeric" autoComplete="off" maxLength={5} />
        </Field>
      </div>
      <fieldset className="m-0 p-0 border-0 grid gap-2" aria-describedby={`${id}-rubric-help ${id}-rubric-total`}>
        <legend className={`${ui.label} mb-1`}>{t('rubricWeights')}</legend>
        <p id={`${id}-rubric-help`} className={`m-0 text-xs ${ui.sub}`}>{t('rubricHelp')}</p>
        <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
          {RUBRIC_CRITERIA.map((k) => (
            <Field key={k} id={`${id}-w-${k}`} label={t(`criterion${capitalise(k)}`)} error={errors[k]} ui={ui}>
              <input {...describe(`${id}-w-${k}`, { error: errors[k] })} className={ui.input} value={values.weights[k]} onChange={setWeight(k)} inputMode="decimal" autoComplete="off" maxLength={6} />
            </Field>
          ))}
        </div>
        <p id={`${id}-rubric-total`} aria-live="polite" className={`m-0 text-xs font-semibold ${errors.total ? ui.error : ui.sub}`}>
          {t('rubricTotal', { total })}{errors.total ? ` · ${errors.total}` : ''}
        </p>
      </fieldset>
      <FormFooter ui={ui} busy={busy} label={t('createAssignment')} busyLabel={t('creating')} formError={formError} />
    </form>
  );
}

/** Start a group for one assignment. `students` are classmates who are not in a group yet. */
export function GroupForm({ t, ui, isLecturer, students, onSubmit, onCancel }) {
  const id = useId();
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState([]);
  const [errors, setErrors] = useState({});
  const { busy, formError, run } = useSubmit(t);
  const toggle = (uid) => setChosen((list) => (list.includes(uid) ? list.filter((x) => x !== uid) : [...list, uid]));

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!name.trim()) next.name = t('fieldRequired');
    if (isLecturer && chosen.length === 0) next.members = t('chooseMembers');
    setErrors(next);
    if (Object.keys(next).length) return;
    await run(() => onSubmit({ name: name.trim(), memberIds: chosen }));
  };

  return (
    <form onSubmit={submit} noValidate className={`grid gap-3 mt-3 pt-3 border-t ${ui.divider}`}>
      <Field id={`${id}-name`} label={t('groupName')} error={errors.name} ui={ui}>
        <input {...describe(`${id}-name`, { error: errors.name })} className={ui.input} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="off" />
      </Field>
      <fieldset className="m-0 p-0 border-0">
        <legend className={ui.label}>{t(isLecturer ? 'groupMembersLecturer' : 'groupMembers')}</legend>
        {!isLecturer && <p className={`m-0 mb-2 text-xs ${ui.sub}`}>{t('groupMembersHelp')}</p>}
        <div className="grid gap-1 sm:grid-cols-2 max-h-56 overflow-auto">
          {students.map((s) => (
            <label key={s.uid} className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={chosen.includes(s.uid)} onChange={() => toggle(s.uid)} className={ui.focus} />
              <span className="truncate">{s.name}</span>
            </label>
          ))}
        </div>
        {errors.members && <p className={`m-0 mt-1 text-xs font-medium ${ui.error}`}>{errors.members}</p>}
      </fieldset>
      <FormFooter ui={ui} busy={busy} label={t('createGroup')} busyLabel={t('creating')} formError={formError}>
        <button type="button" onClick={onCancel} className={ui.ghostBtn}>{t('cancel')}</button>
      </FormFooter>
    </form>
  );
}
