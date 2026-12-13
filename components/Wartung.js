'use client';

import { useState } from 'react';
import { previewMaintenance, runMaintenance } from '@/app/maintenance-actions';

const mb = (bytes) => (bytes / (1024 * 1024)).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' MB';

export default function Wartung() {
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  async function check() {
    setBusy(true); setErr(''); setResult(null);
    const res = await previewMaintenance();
    setBusy(false);
    if (!res.ok) { setErr(res.error || 'Prüfen fehlgeschlagen.'); setPreview(null); return; }
    setPreview(res);
  }

  async function clean() {
    setBusy(true); setErr('');
    const res = await runMaintenance();
    setBusy(false);
    setPreview(null);
    if (res.error && res.imagesDeleted === undefined) { setErr(res.error); return; }
    setResult(res);
  }

  const nothing = preview && preview.images === 0 && preview.logins.length === 0;

  return (
    <>
      <div className="vhead"><h2>Wartung</h2><span className="vs">Speicher und Logins aufräumen</span></div>

      {err && <div className="soon"><p>{err}</p></div>}

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="hd"><h2>Aufräumen</h2></div>
        <div className="bd">
          <p style={{ marginTop: 0 }}>
            Löscht Fotos, die zu keinem Fahrzeug, keiner Auktion, keinem Tausch-Inserat und keinem Teamfoto mehr gehören,
            und Logins ohne Mitarbeiterprofil. Fotos, die jünger als eine Stunde sind, bleiben immer stehen. Dein eigener
            Login wird nie gelöscht.
          </p>
          <button className="btn" onClick={check} disabled={busy}>{busy && !preview ? 'Prüfe …' : 'Prüfen'}</button>

          {preview && (
            <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
              {nothing ? (
                <p style={{ margin: 0, color: 'var(--good)', fontWeight: 600 }}>Alles sauber, es gibt nichts zu löschen.</p>
              ) : (
                <>
                  <p style={{ marginTop: 0 }}>
                    Würde gelöscht: <b>{preview.images} Fotos</b> ({mb(preview.imageBytes)}) und <b>{preview.logins.length} Logins</b>.
                    {' '}Es bleiben {preview.keptImages} Fotos, die noch benutzt werden oder ganz neu sind.
                  </p>
                  {preview.logins.length > 0 && (
                    <p style={{ color: 'var(--mut)', fontSize: 13, wordBreak: 'break-word' }}>
                      Logins: {preview.logins.slice(0, 30).join(', ')}{preview.logins.length > 30 ? ' …' : ''}
                    </p>
                  )}
                  <button className="btn prim" onClick={clean} disabled={busy}>{busy ? 'Lösche …' : 'Jetzt löschen'}</button>
                </>
              )}
            </div>
          )}

          {result && (
            <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
              <p style={{ margin: 0, color: result.ok ? 'var(--good)' : 'var(--warn)', fontWeight: 600 }}>
                Gelöscht: {result.imagesDeleted} Fotos ({mb(result.imageBytes || 0)}) und {result.loginsDeleted} Logins.
              </p>
              {result.errors?.length > 0 && (
                <ul style={{ color: 'var(--bad)', fontSize: 13, marginBottom: 0 }}>
                  {result.errors.slice(0, 10).map((e, i) => <li key={i}>{e}</li>)}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
