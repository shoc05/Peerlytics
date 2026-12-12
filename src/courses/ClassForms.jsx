// Join a class with a code (students and lecturers) and create a class (lecturers).
import React, { useId, useState } from 'react';
import { normalizeJoinCode, validateJoinCode } from './joinCode';
import { Field, FormFooter, describe, useSubmit } from './formParts';

export function JoinClassForm({ t, ui, isLecturer, title = null, initialCode = '', onSubmit }) {
  const id = useId();
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState(null);
  const { busy, formError, run } = useSubmit(t);

  const submit = async (e) => {
    e.preventDefault();
    const problem = validateJoinCode(code);
    setError(problem && t(problem));
    if (problem) return;
    if (await run(() => onSubmit(normalizeJoinCode(code)))) setCode('');
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3">
      <h2 className="m-0 text-base font-bold">{title ?? t(isLecturer ? 'joinClassLecturer' : 'joinClass')}</h2>
      <Field
        id={`${id}-code`}
        label={t(isLecturer ? 'lecturerCode' : 'joinCodeLabel')}
        hint={t(isLecturer ? 'joinClassHelpLecturer' : 'joinClassHelpStudent')}
        error={error}
        ui={ui}
      >
        <input
          {...describe(`${id}-code`, { error, hint: true })}
          className={`${ui.input} uppercase tracking-[0.15em] font-semibold`}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={20}
        />
      </Field>
      <FormFooter ui={ui} busy={busy} label={t('joinButton')} busyLabel={t('joining')} formError={formError} />
    </form>
  );
}

const CLASS_NAME = /^[A-Z0-9][A-Z0-9-]{0,19}$/;

export function CreateClassForm({ t, ui, onSubmit }) {
  const id = useId();
  const [name, setName] = useState('');
  const [error, setError] = useState(null);
  const { busy, formError, run } = useSubmit(t);

  const submit = async (e) => {
    e.preventDefault();
    const clean = name.toUpperCase().replace(/\s+/g, '');
    const problem = CLASS_NAME.test(clean) ? null : t('classNameInvalid');
    setError(problem);
    if (problem) return;
    if (await run(() => onSubmit({ name: clean }))) setName('');
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3">
      <h2 className="m-0 text-base font-bold">{t('createClass')}</h2>
      <Field id={`${id}-name`} label={t('className')} hint={t('classNameHelp')} error={error} ui={ui}>
        <input
          {...describe(`${id}-name`, { error, hint: true })}
          className={`${ui.input} uppercase`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          maxLength={24}
        />
      </Field>
      <FormFooter ui={ui} busy={busy} label={t('createClassButton')} busyLabel={t('creating')} formError={formError} />
    </form>
  );
}
