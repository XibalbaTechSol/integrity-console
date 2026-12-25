import { useState } from 'react';
import { useSettings } from '../context/SettingsContext';
import { USERAPI_URL, SHIELD_UI_URL, CORTEX_UI_URL } from '../config';
import { Pill } from '../components/v07/OntologyPrimitives';

export default function SettingsPage() {
  const settings = useSettings();
  const [label, setLabel] = useState('');
  const [msg, setMsg] = useState('');

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    setMsg('Creating API key…');
    try {
      await settings.createApiKey();
      setLabel('');
      setMsg('API key created.');
    } catch (err) {
      setMsg(`Error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <div>
      <div className="ic-head">
        <div>
          <h2>Settings</h2>
          <p>UserAPI endpoint configuration, Auth0 developer API keys, and companion service links.</p>
        </div>
        <Pill tone="accent">ONTOLOGY v0.7.0</Pill>
      </div>

      {msg ? <div className="ic-banner">{msg}</div> : null}

      <div className="ic-grid-2">
        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head"><h3>Connected Endpoints</h3></div>
          <div className="ic-kv-grid">
            <div className="ic-kv"><div className="ic-kv-k">UserAPI</div><div className="ic-kv-v mono ic-tiny">{USERAPI_URL}</div></div>
            <div className="ic-kv"><div className="ic-kv-k">Shield Console</div><div className="ic-kv-v mono ic-tiny">{SHIELD_UI_URL}</div></div>
            <div className="ic-kv"><div className="ic-kv-k">Cortex Studio</div><div className="ic-kv-v mono ic-tiny">{CORTEX_UI_URL}</div></div>
          </div>
        </section>

        <section className="ic-panel" style={{ marginBottom: 0 }}>
          <div className="ic-panel-head"><h3>Developer API Keys</h3></div>
          {settings.apiKeysAuthed ? (
            <form onSubmit={handleCreateKey} className="ic-row">
              <input className="ic-input ic-grow" placeholder="Key label (e.g. ci-reader)" value={label} onChange={e => setLabel(e.target.value)} />
              <button type="submit" className="ic-btn ic-btn-primary">Create Key</button>
            </form>
          ) : (
            <div className="ic-small ic-muted">Sign in via Auth0 SSO to manage developer API keys.</div>
          )}
        </section>
      </div>
    </div>
  );
}
