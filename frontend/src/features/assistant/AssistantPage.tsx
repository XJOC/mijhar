import { useRef, useState } from 'react';

import { Button } from '../../components/Button';
import { Field, inputClass } from '../../components/form';
import { ShowColumnButton } from '../../components/ShowColumnButton';
import { t } from '../../i18n';
import { fillLtr } from '../mail/fillLtr';
import { Assistant } from './Assistant';
import { clientConfig, validPath, type Client, type Paths } from './setup';

const examples: Paths = {
  node: '/usr/local/bin/node',
  server: '/opt/mijhar-mcp/server.mjs',
  file: '/home/user/private/mijhar.json',
};

function Snippet({ text, client }: { text: string; client: Client }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
  async function copyText() {
    try {
      await navigator.clipboard.writeText(text);
      setCopy('done');
    } catch {
      field.current?.select();
      setCopy('failed');
    }
  }

  return (
    <div className="grid min-w-0 gap-2 border-t border-seam pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0 text-control text-ink-2">
          {client === 'codex' ? fillLtr(t('assistant.codex_hint'), { path: '~/.codex/config.toml' }) : t('assistant.json_hint')}
        </p>
        <Button className="shrink-0 max-phone:min-h-11" onClick={() => void copyText()}>
          {t(copy === 'done' ? 'pwdialog.copied' : 'pwdialog.copy')}
        </Button>
      </div>
      {copy === 'failed' && <p role="status" className="text-label text-warn">{t('assistant.copy_failed')}</p>}
      <textarea ref={field} aria-label={t('assistant.setup')} readOnly dir="ltr" autoComplete="off" spellCheck={false}
        className={`${inputClass} min-w-0 field-sizing-content font-mono text-mono-small`} rows={client === 'codex' ? 7 : 14}
        value={text} onFocus={e => e.currentTarget.select()} />
    </div>
  );
}

function PathField({ name, path, change }: { name: keyof Paths; path: string; change: (value: string) => void }) {
  const [touched, setTouched] = useState(false);
  return (
    <Field label={t(`assistant.${name}`)} error={touched && !validPath(path, name) ? 'assistant.invalid_path' : undefined}>
      {props => <input {...props} dir="ltr" autoComplete="off" autoCapitalize="none" spellCheck={false}
        className={`${inputClass} min-w-0 font-mono text-mono-small`} value={path} placeholder={examples[name]}
        maxLength={4096} onChange={e => change(e.target.value)} onBlur={() => setTouched(true)} />}
    </Field>
  );
}

function Setup() {
  const [client, setClient] = useState<Client>('codex');
  const [paths, setPaths] = useState<Paths>({ node: '', server: '', file: '' });
  const text = clientConfig(client, paths);
  return (
    <section className="grid min-w-0 gap-3">
      <h2 className="text-title font-semibold">{t('assistant.setup')}</h2>
      <div className="grid min-w-0 gap-1">
        <p className="text-control text-ink-2">{fillLtr(t('assistant.paths'), { node: 'Node.js 22.13' })}</p>
        <p className="text-label text-muted"><bdi dir="ltr" className="font-mono text-mono-small">
          {['server.mjs', 'client.mjs', 'protocol.mjs', 'tools.mjs'].join(' · ')}
        </bdi></p>
      </div>
      <div className="grid min-w-0 gap-3 phone:grid-cols-2">
        <Field label={t('assistant.client')}>
          {props => <select {...props} value={client} className={inputClass}
            onChange={e => setClient(e.target.value === 'json' ? 'json' : 'codex')}>
            <option value="codex">{t('assistant.codex')}</option>
            <option value="json">{t('assistant.local_json')}</option>
          </select>}
        </Field>
        {(['node', 'server', 'file'] as const).map(name => (
          <PathField key={name} name={name} path={paths[name]} change={value => setPaths({ ...paths, [name]: value })} />
        ))}
      </div>
      <p className="text-label text-muted">{t('assistant.private_file')}</p>
      {text && <Snippet key={text} text={text} client={client} />}
    </section>
  );
}

export function AssistantPage() {
  return (
    <section className="flex max-w-4xl flex-col gap-4">
      <header className="flex items-center gap-2">
        <ShowColumnButton />
        <h1 className="text-headline font-semibold">{t('assistant.link')}</h1>
      </header>
      <div className="min-w-0 rounded-md border border-seam bg-panel p-4 max-phone:p-3">
        <Assistant><Setup /></Assistant>
      </div>
    </section>
  );
}
