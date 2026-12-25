import { t } from '../../../i18n';
import { SettingLine, SettingSheet } from '../SettingLine';
import { suspendFields } from './api';
import { Removal, type LocalProps } from './Removal';

/** Closes the whole database at once, which is due before its tables or its connection change. */
export function SuspendSource(props: LocalProps) {
  const { projectId, settings } = props;
  if (settings.state !== 'protected') return null;
  return (
    <SettingSheet>
      <SettingLine label={t('fieldRevoke.suspend')}>
        <Removal {...props} label={t('fieldRevoke.suspend_now')} hint={t('fieldRevoke.suspend_hint')}>
          {({ confirm }) => (
            <>
              <p className="text-pretty">{t('fieldRevoke.stop')}</p>
              <p className="text-pretty">{t('fieldRevoke.links')}</p>
              {confirm(t('fieldRevoke.confirmStop'), () => suspendFields(projectId, settings.revision))}
            </>
          )}
        </Removal>
      </SettingLine>
    </SettingSheet>
  );
}
