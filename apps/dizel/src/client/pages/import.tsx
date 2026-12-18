import { useState } from 'react';
import { parseDrivers, type SheetDriver } from '../../shared/drivers-sheet';
import { api } from '../api';
import { errorText } from '../i18n';
import { readSheets } from '../xlsx';
import { Icon, PageHead, useApp } from '../ui';

type Found = { drivers: SheetDriver[]; objects: string[] };
type Result = { drivers_added: number; machines_added: number; objects_added: number };

/** Loads the «Водители» sheet of the monthly timesheet: drivers, their machines and the objects. Safe to repeat. */
export function ImportPage() {
  const { t } = useApp();
  const [found, setFound] = useState<Found | null>(null);
  const [stage, setStage] = useState<'idle' | 'reading' | 'ready' | 'uploading' | 'done'>('idle');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setResult(null);
    setStage('reading');
    try {
      const sheets = readSheets(new Uint8Array(await file.arrayBuffer()), ['Водители'], 80);
      const f = parseDrivers(sheets['Водители'] ?? []);
      if (!f.drivers.length) {
        setError(t('no_drivers_found'));
        setStage('idle');
        return;
      }
      setFound(f);
      setStage('ready');
    } catch {
      setError(t('bad_file'));
      setStage('idle');
    }
  };
  const send = async () => {
    setStage('uploading');
    setError('');
    try {
      setResult(await api<Result>('POST', '/import/drivers', found));
      setStage('done');
    } catch (e) {
      setError(errorText(e, t));
      setStage('ready');
    }
  };

  return (
    <>
      <PageHead back="/menu" title={t('import')} sub={t('import_sub')} />
      <div className="card">
        <label className="btn primary">
          <Icon name="upload" size={18} /> {t('choose_file')}
          <input type="file" accept=".xlsx" hidden disabled={stage === 'reading' || stage === 'uploading'} onChange={(e) => choose(e.target.files?.[0])} />
        </label>
        <p className="muted" style={{ marginTop: 10 }}>{t('import_again')}</p>
        {stage === 'reading' && <p>{t('reading')}</p>}
        {error && <p className="err" role="alert">{error}</p>}
      </div>
      {found && stage !== 'idle' && (
        <div className="card">
          <h3>{t('found')}</h3>
          <div className="nums">
            <div><span>{t('drivers')}</span><b>{found.drivers.length}</b></div>
            <div><span>{t('machines')}</span><b>{new Set(found.drivers.map((d) => d.machine)).size}</b></div>
            <div><span>{t('objects')}</span><b>{found.objects.length}</b></div>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead><tr><th>{t('full_name')}</th><th>{t('position')}</th><th>{t('contract')}</th></tr></thead>
              <tbody>
                {found.drivers.map((d) => (
                  <tr key={d.name}>
                    <td className="main-cell">{d.name}</td>
                    <td data-l={t('position')}>{d.position}</td>
                    <td data-l={t('contract')}>{d.contract}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {found.objects.length > 0 && <p className="meta">{t('objects')}: {found.objects.join(', ')}</p>}
          {stage === 'ready' && <button className="btn primary" style={{ marginTop: 12 }} onClick={send}>{t('upload')}</button>}
          {stage === 'uploading' && <p>{t('uploading')}</p>}
          {stage === 'done' && result && (
            <>
              <p className="ok">
                {t('import_done')}: {t('drivers')} +{result.drivers_added}, {t('machines')} +{result.machines_added}, {t('objects')} +{result.objects_added} {t('added')}.
              </p>
              <p className="muted">{t('import_passwords')}</p>
            </>
          )}
        </div>
      )}
    </>
  );
}
