import { t } from '../../../i18n';
import { suspendFields } from './api';
import { Removal, type LocalProps } from './Removal';

export function SuspendSource(props: LocalProps) {
  const { projectId, settings } = props;
  if (settings.state !== 'protected') return null;
  return (
    <Removal {...props} label={t('fieldRevoke.suspend')}>
      {({ confirm }) => (
        <>
          <p>{t('fieldRevoke.stop')}</p>
          <p>{t('fieldRevoke.links')}</p>
          {confirm(t('fieldRevoke.confirmStop'), () => suspendFields(projectId, settings.revision))}
        </>
      )}
    </Removal>
  );
}
