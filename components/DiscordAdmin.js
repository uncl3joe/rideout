'use client';

import { useEffect, useState } from 'react';
import { getDiscordStatus, postRulesMessage } from '@/app/discord-actions';

// Zeichen fuer den Schluessel (ohne leicht verwechselbare wie 0/O, 1/l/I).
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

const mono = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13, wordBreak: 'break-all' };
const boxed = { ...mono, flex: 1, background: 'var(--bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '9px 11px' };

function StatusRow({ ok, label, detail }) {
  return (
    <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', padding: '6px 0' }}>
      <span style={{ color: ok ? 'var(--good)' : 'var(--bad)', fontWeight: 700, width: 16, flex: 'none' }}>{ok ? '✔' : '✖'}</span>
      <span><b>{label}</b>{detail ? <span style={{ color: 'var(--mut)' }}> – {detail}</span> : null}</span>
    </div>
  );
}

export default function DiscordAdmin() {
  const [status, setStatus] = useState(null);
  const [err, setErr] = useState('');
  const [endpoint, setEndpoint] = useState('/api/discord/mcp');
  const [secret, setSecret] = useState('');
  const [msg, setMsg] = useState('');
  const [rules, setRules] = useState(null);
  const [posting, setPosting] = useState(false);

  function flash(m) { setMsg(m); setTimeout(() => setMsg(''), 2500); }

  async function load() {
    const res = await getDiscordStatus();
    if (!res.ok) { setErr(res.error || 'Konnte Status nicht laden.'); return; }
    setErr('');
    setStatus(res.status);
  }
  useEffect(() => {
    load();
    try { setEndpoint(window.location.origin + '/api/discord/mcp'); } catch { /* SSR */ }
  }, []);

  async function postRules() {
    setPosting(true); setRules(null);
    const res = await postRulesMessage();
    setPosting(false);
    setRules(res);
    if (res.ok) load();
  }

  function generate() {
    const bytes = new Uint8Array(40);
    crypto.getRandomValues(bytes);
    setSecret(Array.from(bytes, (b) => CHARS[b % CHARS.length]).join(''));
  }
  async function copy(value, what) {
    try {
      await navigator.clipboard.writeText(value);
      flash((what || 'Text') + ' kopiert');
    } catch {
      flash('Kopieren nicht möglich');
    }
  }

  return (
    <>
      <div className="vhead"><h2>Discord</h2><span className="vs">Connector-Status und Schlüssel</span></div>

      {err && <div className="soon"><p>{err}</p></div>}

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="hd">
          <h2>Status</h2>
          {status && (
            <span className="tag" style={status.ready ? { borderColor: 'var(--good)', color: 'var(--good)' } : { borderColor: 'var(--warn)', color: 'var(--warn)' }}>
              {status.ready ? 'bereit' : 'unfertig'}
            </span>
          )}
        </div>
        <div className="bd">
          {!status ? (
            <p style={{ color: 'var(--mut)' }}>Lädt …</p>
          ) : (
            <>
              <StatusRow ok={status.tokenSet} label="DISCORD_BOT_TOKEN" detail={status.tokenSet ? 'gesetzt' : 'fehlt'} />
              <StatusRow ok={status.guildSet} label="DISCORD_GUILD_ID" detail={status.guildSet ? 'gesetzt' : 'fehlt oder ungültig'} />
              <StatusRow ok={status.secretSet} label="MCP_SECRET" detail={status.secretSet ? 'gesetzt' : `fehlt oder kürzer als ${status.minSecret} Zeichen`} />
              <StatusRow ok={status.connection.ok} label="Verbindung zu Discord" detail={status.connection.text} />
              {status.buttons && <StatusRow ok={status.buttons.ok} label="Buttons (Regeln & Rollen)" detail={status.buttons.text} />}
              <p style={{ marginTop: 10, marginBottom: 0 }}>
                {status.ready
                  ? <span style={{ color: 'var(--good)', fontWeight: 600 }}>Alles bereit.</span>
                  : <span style={{ color: 'var(--warn)', fontWeight: 600 }}>Noch nicht fertig eingerichtet – siehe unten.</span>}
              </p>
            </>
          )}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="hd"><h2>Regeln &amp; Rollen</h2></div>
        <div className="bd">
          <p style={{ marginTop: 0 }}>
            Postet die Hausregeln mit Banner und den Buttons „Regeln akzeptieren“, „Auktionen“ und „Fahrzeughandel“ in den
            Channel Regeln/Rollen. Steht die Nachricht schon dort, wird sie aktualisiert. Beim ersten Mal trägt der Bot außerdem
            die Adresse für die Button-Klicks bei Discord ein.
          </p>
          <button className="btn prim" onClick={postRules} disabled={posting}>{posting ? 'Poste …' : 'Regeln & Rollen posten'}</button>
          {rules && (
            rules.ok ? (
              <p style={{ marginBottom: 0, color: 'var(--good)', fontWeight: 600 }}>
                {rules.action === 'updated' ? 'Aktualisiert.' : 'Gepostet.'}{' '}
                <a href={rules.link} target="_blank" rel="noreferrer" style={{ color: 'var(--good)' }}>In Discord ansehen</a>
              </p>
            ) : (
              <p style={{ marginBottom: 0, color: 'var(--bad)' }}>{rules.error}</p>
            )
          )}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="hd"><h2>In Claude eintragen</h2></div>
        <div className="bd">
          <p style={{ marginTop: 0, color: 'var(--mut)', fontSize: 13 }}>In Claude unter Customize → Connectors → „+ Add“ → „Add custom connector“.</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div>
              <div style={{ fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', color: 'var(--mut)', marginBottom: 4 }}>Adresse (MCP-URL)</div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span style={boxed}>{endpoint}</span>
                <button className="btn" style={{ padding: '8px 12px', flex: 'none' }} onClick={() => copy(endpoint, 'Adresse')}>Kopieren</button>
              </div>
            </div>
            <div><b>Anmeldung:</b> <span style={{ color: 'var(--mut)' }}>„No sign in“ (keine Anmeldung)</span></div>
            <div><b>Request-Header:</b> <span style={{ color: 'var(--mut)' }}>Name</span> <span style={mono}>Authorization</span><span style={{ color: 'var(--mut)' }}>, Wert</span> <span style={mono}>Bearer DEIN_MCP_SECRET</span></div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="hd"><h2>Geheimen Schlüssel erzeugen</h2></div>
        <div className="bd">
          <button className="btn" onClick={generate}>Schlüssel erzeugen</button>
          {secret && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
              <span style={boxed}>{secret}</span>
              <button className="btn" style={{ padding: '8px 12px', flex: 'none' }} onClick={() => copy(secret, 'Schlüssel')}>Kopieren</button>
            </div>
          )}
          <p style={{ fontSize: 12, color: 'var(--faint)', marginTop: 10, lineHeight: 1.5 }}>
            Der Schlüssel wird nur hier in deinem Browser erzeugt und nirgends gespeichert. Trag ihn bei Vercel als <span style={mono}>MCP_SECRET</span> ein und klicke danach auf „Redeploy“.
          </p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="hd"><h2>Einrichtung in Kürze</h2></div>
        <div className="bd">
          <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.7 }}>
            <li>Bei Vercel unter Settings → Environment Variables <span style={mono}>DISCORD_BOT_TOKEN</span>, <span style={mono}>DISCORD_GUILD_ID</span> und <span style={mono}>MCP_SECRET</span> eintragen (optional <span style={mono}>POST_USERNAME</span> und <span style={mono}>POST_AVATAR_URL</span>).</li>
            <li>Deployments → beim neuesten Deployment „Redeploy“, damit die Werte greifen.</li>
            <li>Diese Seite neu laden – alle Punkte oben sollten grün sein.</li>
            <li>In Claude den Connector wie oben eintragen und im Chat über „+“ → Connectors einschalten.</li>
          </ol>
        </div>
      </div>

      <div className={'toast' + (msg ? ' on' : '')}>{msg}</div>
    </>
  );
}
