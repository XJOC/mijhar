import { useState, type ReactNode } from 'react';

import type { Project, SourceKind } from '../../../api/types';
import { Field, Form, inputClass } from '../../../components/form';
import { t, type MessageKey } from '../../../i18n';
import { ConnectionFields, textInput, type FormErrors } from './ConnectionFields';
import { FORM_GRID, THIRD, TWO_THIRDS } from './formGrid';
import { ProjectRequestError } from './ProjectRequestError';
import {
  parseProjectForm, passwordRequired, projectToForm, suggestedSlug, type ProjectBody, type ProjectForm as FormState,
} from './projectInput';
import { isRare, RareFields } from './RareFields';

/** The kinds a project can have today; the server refuses the rest. */
const KINDS: readonly { kind: SourceKind; label: MessageKey }[] = [
  { kind: 'mysql', label: 'projects.kind_mysql' },
  { kind: 'postgres', label: 'projects.kind_postgres' },
  { kind: 'sqlite', label: 'projects.kind_sqlite' },
];

function toKind(value: string): SourceKind | undefined {
  return KINDS.find((entry) => entry.kind === value)?.kind;
}

function KindField({ value, onChange }: { value: SourceKind; onChange: (kind: SourceKind) => void }) {
  return (
    <Field label={t('projects.kind')}>
      {(props) => (
        <select
          {...props}
          value={value}
          onChange={(event) => onChange(toKind(event.target.value) ?? value)}
          className={inputClass}
        >
          {KINDS.map((entry) => (
            <option key={entry.kind} value={entry.kind}>
              {t(entry.label)}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

const differs = (form: FormState, saved: FormState) => (Object.keys(saved) as (keyof FormState)[]).some((key) => form[key] !== saved[key]);

/** What is typed and what is wrong with it. The identifier follows the database's own name until somebody writes one. */
function useTyped(initial: FormState, others: readonly Project[]) {
  const [typed, setTyped] = useState<Omit<FormState, 'slug'> & { slug: string | null }>({ ...initial, slug: initial.slug === '' ? null : initial.slug });
  const [errors, setErrors] = useState<FormErrors>({});
  const form: FormState = { ...typed, slug: typed.slug ?? suggestedSlug(typed, others) };

  /** Marks what is wrong and answers it. An identifier that waits for the name it follows is not wrong: that name is. */
  function mark({ slug, ...rest }: FormErrors): FormErrors {
    const waits = typed.slug === null && (rest.db_name !== undefined || rest.env_url_key !== undefined);
    const wrong = waits || slug === undefined ? rest : { ...rest, slug };
    setErrors(wrong);
    return wrong;
  }

  function change(part: Partial<FormState>) {
    setTyped((current) => ({ ...current, ...part }));
    // What was said about a field was said about what it held before.
    setErrors((said) => Object.fromEntries(Object.entries(said).filter(([key]) => !(key in part))));
  }

  return { form, change, errors, mark, settle: (saved: Project) => setTyped(projectToForm(saved)) };
}

interface ProjectFormProps {
  /** The saved values, or the starting ones of a database that is being added. */
  initial: FormState;
  /** The project already stores a password; the server never sends it back, so this is all the form can know. */
  hasPassword: boolean;
  /** The other databases, whose identifiers and variables are taken. */
  others: readonly Project[];
  /** There is no such database yet, so its button is the one to press from the start. */
  adding?: boolean;
  submitLabel: string;
  pending: boolean;
  error: unknown;
  /** What stands beside the save button, which can depend on whether something waits for it. */
  beside: (unsaved: boolean) => ReactNode;
  /** `settle` puts what the server kept into the form. */
  onSubmit: (body: ProjectBody, settle: (saved: Project) => void) => void;
}

/** The same fields for adding and editing a project. */
export function ProjectForm({ initial, hasPassword, others, adding = false, submitLabel, pending, error, beside, onSubmit }: ProjectFormProps) {
  const { form, change, errors, mark, settle } = useTyped(initial, others);
  const [rare, setRare] = useState(false);
  const binding = { form, change };
  // `initial` holds the saved values on the edit form, the only one where a password can already exist.
  const savedAddress = hasPassword ? { host: initial.host, port: initial.port, user: initial.user } : null;
  const unsaved = adding || differs(form, initial);

  function submit() {
    const result = parseProjectForm(form, savedAddress, others);
    if (isRare(mark(result.ok ? {} : result.errors))) {
      setRare(true);
    }
    if (result.ok) {
      onSubmit(result.body, settle);
    }
  }

  return (
    <section
      aria-label={t(adding ? 'projects.add' : 'projects.edit')}
      className="min-w-0 rounded-sheet bg-panel p-5 wrap-anywhere max-phone:p-4 max-phone:[&_button]:h-auto max-phone:[&_button]:min-h-11 max-phone:[&_button]:whitespace-normal"
    >
      <Form onSubmit={submit} submitLabel={submitLabel} pending={pending} primary={unsaved} error={null} actions={<>{beside(unsaved)}<ProjectRequestError error={error} /></>}>
        <div className={FORM_GRID}>
          <div className={TWO_THIRDS}>
            <Field label={t('projects.name')} hint={t('projects.name_hint')} error={errors.name}>
              {textInput(binding, 'name', false, { autoFocus: adding })}
            </Field>
          </div>
          <div className={THIRD}>
            <KindField value={form.kind} onChange={(kind) => change({ kind, method: kind === 'mysql' ? form.method : 'env' })} />
          </div>
        </div>
        <ConnectionFields {...binding} errors={errors} hasPassword={hasPassword} passwordNeeded={passwordRequired(form, savedAddress)} adding={adding} />
        <RareFields {...binding} errors={errors} open={rare} onToggle={() => setRare(!rare)} />
      </Form>
    </section>
  );
}
