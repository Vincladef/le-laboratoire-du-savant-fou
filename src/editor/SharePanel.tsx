import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, ExternalLink, Link2, X } from 'lucide-react';
import { api, json } from '../lib/api';

type Share = { token: string; mode: string };

export function SharePanel({
  id,
  flush,
  onClose,
}: {
  id: string;
  flush: () => Promise<void>;
  onClose: () => void;
}) {
  const [share, setShare] = useState<Share | null>(null);
  const [mode, setMode] = useState('live');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    void api<Share | null>(`/documents/${id}/share`)
      .then((result) => {
        if (!mounted) return;
        setShare(result);
        if (result) setMode(result.mode);
      })
      .catch((cause) => {
        if (mounted) setError((cause as Error).message);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [id]);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const link = share ? `${location.origin}/s/${share.token}` : '';

  return (
    <aside className="share-panel" aria-label="Partager le document">
      <div className="share-panel-heading">
        <div className="share-panel-title">
          <Link2 size={19} aria-hidden="true" />
          <strong>Partager le document</strong>
        </div>
        <button className="icon-button" aria-label="Fermer le partage" onClick={onClose}>
          <X size={17} />
        </button>
      </div>
      <p className="share-panel-description">
        Toute personne disposant du lien peut consulter ce document, réviser les passages et créer
        sa propre copie.
      </p>
      {loading ? (
        <p className="share-panel-loading" role="status">Vérification du lien…</p>
      ) : share ? (
        <>
          <div className="share-link-field">
            <label htmlFor="share-link-input">Lien de partage</label>
            <input
              id="share-link-input"
              aria-label="Lien public"
              readOnly
              value={link}
              onFocus={(event) => event.target.select()}
            />
          </div>
          <div className="share-status">
            <span className="share-status-active">
              <CheckCircle2 size={15} aria-hidden="true" /> Lien actif
            </span>
            <span>{share.mode === 'live' ? 'Toujours à jour' : 'Version figée'}</span>
          </div>
          <button
            className="button primary share-copy"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await navigator.clipboard.writeText(link);
                setNotice('Lien copié.');
              })
            }
          >
            <Copy size={16} aria-hidden="true" /> Copier le lien
          </button>
          <div className="share-panel-footer">
            <a href={link} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={15} aria-hidden="true" /> Aperçu visiteur
            </a>
            <button
              className="share-revoke"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api(`/documents/${id}/share`, { method: 'DELETE' });
                  setShare(null);
                  setNotice('Lien révoqué.');
                })
              }
            >
              Révoquer le lien
            </button>
          </div>
        </>
      ) : (
        <>
          <details className="share-options">
            <summary>Options du lien</summary>
            <label>
              Version partagée
              <select value={mode} onChange={(event) => setMode(event.target.value)}>
                <option value="live">Toujours à jour</option>
                <option value="snapshot">Version figée</option>
              </select>
            </label>
          </details>
          <button
            className="button primary share-copy"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await flush();
                setShare(
                  await api<Share>(`/documents/${id}/share`, {
                    method: 'POST',
                    body: json({ mode }),
                  }),
                );
                setNotice('Lien public créé.');
              })
            }
          >
            <Link2 size={16} aria-hidden="true" /> Créer le lien public
          </button>
        </>
      )}
      {error && <p role="alert" className="share-feedback share-error">{error}</p>}
      {notice && <p role="status" className="share-feedback">{notice}</p>}
    </aside>
  );
}
