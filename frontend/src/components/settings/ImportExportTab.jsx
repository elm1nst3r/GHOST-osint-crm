import { useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, Upload, CheckCircle, AlertTriangle, RefreshCw } from 'lucide-react';
import { exportAPI, importAPI } from '../../utils/api';
import { useProject } from '../../contexts/ProjectContext';
import { useModules } from '../../contexts/ModulesContext';
import { formatDateTime } from '../../utils/format';

const ImportExportTab = () => {
  const { t } = useTranslation();
  const { activeProjectId, activeProject } = useProject();
  const { leaksOn } = useModules();
  // Leaked credentials go in only when asked, encrypted with a passphrase.
  const [withLeaks, setWithLeaks] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [importPassphrase, setImportPassphrase] = useState('');
  const sealing = leaksOn && withLeaks;
  const cannotExport = sealing && exportPassphrase.length < 8;
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState(false);
  const [importSuccess, setImportSuccess] = useState(false);
  // What the last import did: { imported, errors } (errors = records skipped).
  const [importResult, setImportResult] = useState(null);
  const [importPreview, setImportPreview] = useState(null);
  const [showImportPreview, setShowImportPreview] = useState(false);
  const importInputRef = useRef(null);

  const handleExport = async (projectId) => {
    try {
      setIsExporting(true);
      setExportSuccess(false);
      await exportAPI.export(projectId, sealing ? exportPassphrase : '');
      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 3000);
    } catch (error) {
      console.error('Error exporting data:', error);
      alert(t('settings.importExport.errorExportData', { message: error.message }));
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportPreview = async (event) => {
    const file = event.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data.version || !data.data) throw new Error(t('settings.importExport.errorInvalidFileFormat'));
      const counts = {};
      Object.entries(data.data).forEach(([key, arr]) => {
        if (Array.isArray(arr)) counts[key] = arr.length;
      });
      setImportPassphrase('');
      setImportPreview({
        leaks: data.leakedCredentials?.sealed ? data.leakedCredentials.count : 0,
        version: data.version,
        exportDate: data.exportDate,
        fileName: file.name,
        fileSize: `${(file.size / 1024).toFixed(1)} KB`,
        counts,
        rawData: data
      });
      setShowImportPreview(true);
    } catch (error) {
      alert(t('settings.importExport.errorReadFile', { message: error.message }));
    }
    event.target.value = '';
  };

  const handleConfirmImport = async () => {
    if (!importPreview) return;
    if (!activeProjectId) {
      alert(t('settings.importExport.errorNoActiveProject'));
      return;
    }
    try {
      setIsImporting(true);
      setImportSuccess(false);
      setImportResult(null);
      setShowImportPreview(false);
      const result = await importAPI.import(leaksOn && importPassphrase ? { ...importPreview.rawData, passphrase: importPassphrase } : importPreview.rawData, activeProjectId);
      setImportPreview(null);
      // Records were skipped: show which instead of reloading them out of sight.
      if (result?.partial) {
        setImportResult({ imported: result.imported || {}, errors: result.errors || [] });
        return;
      }
      setImportSuccess(true);
      setTimeout(() => window.location.reload(), 2000);
    } catch (error) {
      console.error('Error importing data:', error);
      alert(t('settings.importExport.errorImportData', { message: error.message }));
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Export */}
      <div>
        <h3 className="text-lg font-semibold mb-4">{t('settings.importExport.dataExport')}</h3>
        <p className="text-sm text-gray-600 dark:text-slate-400 mb-4">
          {t('settings.importExport.exportDescription')}
        </p>
        {leaksOn && (
          <div className="mb-4 space-y-2">
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-slate-300">
              <input type="checkbox" checked={withLeaks} onChange={(e) => setWithLeaks(e.target.checked)} className="h-4 w-4 rounded-sm" />{t('leaks.export.include')}
            </label>
            {withLeaks && (
              <label className="block text-sm text-gray-700 dark:text-slate-300 max-w-sm">
                {t('leaks.export.passphrase')}
                <input type="password" value={exportPassphrase} onChange={(e) => setExportPassphrase(e.target.value)} autoComplete="new-password" maxLength={500} className="input-base w-full mt-1" />
                <span className="block mt-1 text-xs text-gray-600 dark:text-slate-400">{t('leaks.export.passphraseHint')}</span>
              </label>
            )}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {activeProject && (
            <button onClick={() => handleExport(activeProjectId)} disabled={isExporting || cannotExport} className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 flex items-center disabled:opacity-50 disabled:cursor-not-allowed">
              <Download className="w-4 h-4 me-2" />{t('settings.importExport.exportProject', { name: activeProject.name })}
            </button>
          )}
          <button onClick={() => handleExport()} disabled={isExporting || cannotExport} className={`px-4 py-2 rounded-md flex items-center disabled:opacity-50 disabled:cursor-not-allowed ${activeProject ? 'border border-gray-300 dark:border-slate-600 text-gray-700 dark:text-slate-200 hover:bg-gray-100 dark:hover:bg-slate-700' : 'bg-blue-600 text-white hover:bg-blue-700'}`}>
            {isExporting ? <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-current me-2"></div>{t('settings.importExport.exporting')}</> : <><Download className="w-4 h-4 me-2" />{t('settings.importExport.exportAllData')}</>}
          </button>
        </div>
        <p className="text-xs text-gray-500 dark:text-slate-400 mt-2">{t('settings.importExport.exportNotIncluded')}{leaksOn && !withLeaks && ` ${t('leaks.export.notIncluded')}`}</p>
        {exportSuccess && <div className="mt-2 flex items-center text-green-600 text-sm"><CheckCircle className="w-4 h-4 me-1" />{t('settings.importExport.exportSuccess')}</div>}
      </div>

      {/* Import */}
      <div className="pt-6 border-t">
        <h3 className="text-lg font-semibold mb-4">{t('settings.importExport.dataImport')}</h3>
        <p className="text-sm text-gray-600 dark:text-slate-400 mb-4">
          {t('settings.importExport.importDescription')}
        </p>
        <input ref={importInputRef} type="file" accept="application/json" onChange={handleImportPreview} className="hidden" />
        <button onClick={() => importInputRef.current?.click()} disabled={isImporting} className="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 flex items-center disabled:opacity-50 disabled:cursor-not-allowed">
          {isImporting ? <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white me-2"></div>{t('settings.importExport.importing')}</> : <><Upload className="w-4 h-4 me-2" />{t('settings.importExport.importData')}</>}
        </button>
        {importSuccess && <div className="mt-2 flex items-center text-green-600 text-sm"><CheckCircle className="w-4 h-4 me-1" />{t('settings.importExport.importSuccess')}</div>}
        {importResult && (
          <div role="status" className="mt-3 p-4 rounded-lg border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 space-y-2">
            <p className="text-sm font-medium text-amber-900 dark:text-amber-100">
              {t('settings.importExport.partialTitle', { count: importResult.errors.length })}
            </p>
            {Object.keys(importResult.imported).length > 0 && (
              <p className="text-sm text-amber-800 dark:text-amber-200">
                {t('settings.importExport.partialImported', {
                  list: Object.entries(importResult.imported).map(([k, n]) => `${n} ${k.replace(/([A-Z])/g, ' $1').toLowerCase()}`).join(', '),
                })}
              </p>
            )}
            <details className="text-xs text-amber-800 dark:text-amber-200">
              <summary className="cursor-pointer select-none">{t('settings.importExport.partialShow')}</summary>
              <ul className="mt-2 space-y-1 max-h-60 overflow-y-auto font-mono">
                {importResult.errors.slice(0, 200).map((e, i) => (
                  <li key={i}><bdi>{e.record}</bdi>: {e.error}</li>
                ))}
              </ul>
            </details>
            <button type="button" onClick={() => window.location.reload()} className="inline-flex items-center gap-x-1.5 px-3 py-1.5 text-sm rounded-md bg-amber-600 text-white hover:bg-amber-700">
              <RefreshCw className="w-4 h-4" />{t('settings.importExport.reloadNow')}
            </button>
          </div>
        )}
        <div className="mt-4 p-4 bg-amber-50 border border-amber-200 rounded-lg">
          <div className="flex items-start">
            <AlertTriangle className="w-5 h-5 text-amber-600 me-2 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm text-amber-800 font-medium">{t('settings.importExport.importantNotes')}</p>
              <ul className="text-sm text-amber-700 mt-1 list-disc list-inside">
                <li>{t('settings.importExport.noteMerge')}</li>
                <li>{t('settings.importExport.noteMatchingIds')}</li>
                <li>{t('settings.importExport.noteBackup')}</li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      {/* Import Preview Modal */}
      {showImportPreview && importPreview && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-slate-800 rounded-lg shadow-xl p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-semibold mb-4">{t('settings.importExport.importPreview')}</h3>
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[[t('settings.importExport.fileName'), importPreview.fileName], [t('settings.importExport.fileSize'), importPreview.fileSize], [t('settings.importExport.version'), importPreview.version], [t('settings.importExport.exportDate'), formatDateTime(importPreview.exportDate, undefined, t('settings.importExport.notAvailable'))]].map(([label, value]) => (
                  <div key={label}>
                    <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{label}</label>
                    <p className="text-sm text-gray-900 dark:text-slate-100">{value}</p>
                  </div>
                ))}
              </div>
              <div className="border-t pt-4">
                <h4 className="text-sm font-medium text-gray-700 dark:text-slate-300 mb-3">{t('settings.importExport.recordsToImport')}</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {Object.entries(importPreview.counts).map(([key, count]) => (
                    <div key={key} className="flex justify-between items-center bg-gray-50 dark:bg-slate-900 px-3 py-2 rounded-sm">
                      <span className="text-sm text-gray-700 dark:text-slate-300 capitalize">{key.replace(/([A-Z])/g, ' $1').trim()}</span>
                      <span className="text-sm font-medium text-gray-900 dark:text-slate-100">{count}</span>
                    </div>
                  ))}
                </div>
              </div>
              {importPreview.leaks > 0 && (
                <div className="border-t pt-4 text-sm text-gray-700 dark:text-slate-300">
                  <p>{t('leaks.import.found', { count: importPreview.leaks })} {!leaksOn && t('leaks.import.off')}</p>
                  {leaksOn && (
                    <label className="block mt-2 max-w-sm">
                      {t('leaks.import.passphrase')}
                      <input type="password" value={importPassphrase} onChange={(e) => setImportPassphrase(e.target.value)} autoComplete="off" maxLength={500} className="input-base w-full mt-1" />
                      <span className="block mt-1 text-xs text-gray-600 dark:text-slate-400">{t('leaks.import.passphraseHint')}</span>
                    </label>
                  )}
                </div>
              )}
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
                <div className="flex items-start">
                  <AlertTriangle className="w-5 h-5 text-amber-600 me-2 shrink-0 mt-0.5" />
                  <p className="text-sm text-amber-700">{t('settings.importExport.confirmMergeWarning')}</p>
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-x-2 mt-6">
              <button onClick={() => { setShowImportPreview(false); setImportPreview(null); }} className="px-4 py-2 text-gray-700 dark:text-slate-300 bg-gray-100 dark:bg-slate-700 rounded-md hover:bg-gray-200 dark:hover:bg-slate-600">{t('common.cancel')}</button>
              <button onClick={handleConfirmImport} className="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700">{t('settings.importExport.confirmImport')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ImportExportTab;
