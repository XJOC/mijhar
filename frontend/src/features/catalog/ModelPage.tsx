import { Link } from 'react-router';

import type { Meaning, Model, ModelDefinition } from '../../api/catalogTypes';
import type { Layout } from '../../api/types';
import { Icon } from '../../components/icons';
import { t } from '../../i18n';
import { BuilderIcon, type BuilderIconName } from '../builder/builderIcons';
import { LINE_ACTION } from '../dashboards/cardTools';
import { useBoardLayout } from '../dashboards/useBoardLayout';
import { CatalogHead, Part, StoppedTag, type Scope } from './catalogParts';
import { catalogPath, type CatalogRoute } from './catalogRoute';
import { DerivedQuestions } from './DerivedQuestions';
import { Metrics } from './Metrics';

const MARK: Record<Meaning, BuilderIconName> = { identifier: 'key', dimension: 'tag', date: 'date', quantity: 'number', money: 'money' };

// Beside the work on a wide window, under it on others. A card ends with its text; the seam runs as far as the work beside it.
const FACTS: Record<Layout, string> = {
  spaced: 'rounded-sheet bg-panel p-5 max-phone:p-4',
  seamed: 'self-stretch border-seam sheet:border-s sheet:ps-6 max-sheet:border-t max-sheet:pt-4.5',
};

/** What the model holds, always in sight of whoever asks from it: one row's meaning, then the fields and how each may be used. */
function Facts({ definition: { grain, fields } }: { definition: ModelDefinition }) {
  return (
    <section aria-label={t('catalogHome.fields')} className={`min-w-0 text-control ${FACTS[useBoardLayout()]}`}>
      <p className="text-label text-muted">{t('catalogHome.grain')}</p>
      <p className="font-medium"><bdi>{grain}</bdi></p>
      {fields.length > 0 && (
        <>
          <h2 className="mt-4 text-title font-semibold">{t('catalogHome.fields')}</h2>
          <ul className="divide-y divide-seam">
            {fields.map(({ key, label, description, meaning, unit }) => (
              <li key={key} className="flex min-w-0 gap-2.5 py-2.5 last:pb-0">
                <BuilderIcon name={MARK[meaning]} size={18} className="mt-1 text-muted" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="min-w-0 font-medium"><bdi>{label}</bdi></p>
                    <p className="text-label text-muted">
                      {t(`catalogHome.${meaning}`)}
                      {unit && <> · <bdi>{unit === 'riyal' || unit === 'halala' ? t(`catalogHome.${unit}`) : unit}</bdi></>}
                    </p>
                  </div>
                  <p className="text-label text-ink-2"><bdi>{description}</bdi></p>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

const TAB = `${LINE_ACTION} aria-[current=page]:bg-nav-on aria-[current=page]:font-semibold aria-[current=page]:text-ink`;

/** The two uses of a model: questions that follow it, and the metrics its boards share. */
function Uses({ route }: { route: CatalogRoute }) {
  return (
    <nav aria-label={t('catalogHome.title')} className="flex flex-wrap items-center gap-0.5">
      {[false, true].map((metrics) => {
        const label = t(metrics ? 'catalogHome.metrics' : 'catalogHome.questions');
        return Boolean(route.metrics) === metrics
          ? <span key={label} aria-current="page" className={TAB}>{label}</span>
          : <Link key={label} to={catalogPath(route, { modelId: route.modelId, metrics })} className={TAB}>{label}</Link>;
      })}
    </nav>
  );
}

/** One model: what it is, then its questions or its metrics beside its fields. */
export function ModelPage({ route, access, model }: Scope & { model: Model }) {
  const { name, description } = model.definition;
  const { admin } = access;
  return (
    <>
      <CatalogHead route={route} access={access} name={name} tag={!model.active && <StoppedTag />}>
        {admin && (
          <Link to={catalogPath(route, { questionId: model.question_id })} className={`${LINE_ACTION} max-phone:-ms-2.75 max-phone:self-start`}>
            <Icon name="build" />
            {t('catalogHome.review')}
          </Link>
        )}
      </CatalogHead>
      <p className="mt-1.5 max-w-[80ch] text-ink-2 text-pretty"><bdi>{description}</bdi></p>
      {model.active ? (
        <div className="mt-6.5 grid grid-cols-[minmax(0,1fr)_20rem] items-start gap-6 max-sheet:grid-cols-1">
          {/* The tool draws no box of its own, so what it can start stands at the end of the tabs' line. */}
          <div className="flex min-w-0 flex-wrap items-center gap-4 [&>*]:min-w-0">
            <Uses route={route} />
            {route.metrics
              ? <Metrics model={model} folderId={route.folderId} admin={admin} />
              : <DerivedQuestions model={model} folderId={route.folderId} />}
          </div>
          <Facts definition={model.definition} />
        </div>
      ) : (
        <Part className="mt-6.5"><p role="status">{t('catalogHome.stoppedHint')}</p></Part>
      )}
    </>
  );
}
