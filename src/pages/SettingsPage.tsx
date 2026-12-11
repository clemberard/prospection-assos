import { useState, type FormEvent } from 'react';
import { deleteMember, saveMember } from '../domain/actions';
import { DATA_PATH } from '../data/crmStore';
import { parseDataset } from '../data/schema';
import { put, del, type Op } from '../data/ops';
import { COLLECTIONS } from '../data/schema';
import { deriveKey, exportKey, randomSalt } from '../lib/crypto';
import { relativeDay } from '../lib/dates';
import { useCrm } from '../store/CrmContext';
import { isKeyRemembered, loadConfig, saveConfig, saveStoredKey } from '../store/session';
import { verifyConnection, writeAccessProblem } from '../data/github/api';
import { Avatar, Banner, Button, Card, Field, PageHeader, SectionTitle } from '../components/ui';
import { IconEdit, IconTrash } from '../components/Icons';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function SettingsPage({ onLogout }: { onLogout: () => Promise<void> }) {
  const { data, me, setMe, commit, status, store } = useCrm();
  const config = loadConfig();
  const [nom, setNom] = useState('');
  const [editing, setEditing] = useState<string>();
  const [editNom, setEditNom] = useState('');

  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [passMsg, setPassMsg] = useState<{ tone: 'info' | 'error'; text: string }>();
  const [busy, setBusy] = useState(false);
  const [importMsg, setImportMsg] = useState<{ tone: 'info' | 'error'; text: string }>();

  async function changePassphrase(e: FormEvent) {
    e.preventDefault();
    setPassMsg(undefined);
    if (p1.length < 12) return setPassMsg({ tone: 'error', text: 'Au moins 12 caractères.' });
    if (p1 !== p2) return setPassMsg({ tone: 'error', text: 'Les deux phrases ne correspondent pas.' });
    if (!confirm('Changer la phrase de passe de toute l’équipe ? Tes collègues devront saisir la nouvelle.')) return;
    setBusy(true);
    try {
      const key = await deriveKey(p1, randomSalt());
      await store.rotateKey(key);
      saveStoredKey(await exportKey(key), isKeyRemembered());
      setP1('');
      setP2('');
      setPassMsg({ tone: 'info', text: 'Phrase de passe changée. Transmets-la à l’équipe par un canal sûr.' });
    } catch (err) {
      setPassMsg({ tone: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  const [token, setToken] = useState('');
  const [tokenMsg, setTokenMsg] = useState<{ tone: 'info' | 'error'; text: string }>();

  async function changeToken(e: FormEvent) {
    e.preventDefault();
    if (!config) return;
    setTokenMsg(undefined);
    setBusy(true);
    try {
      const next = { ...config, token: token.trim() };
      const info = await verifyConnection(next);
      const problem = writeAccessProblem(info);
      if (problem) throw new Error(problem);
      saveConfig({ ...next, login: info.login });
      // Les modifications en attente sont gardées et envoyées avec le nouveau token.
      await store.useToken(next.token);
      setToken('');
      setTokenMsg({ tone: 'info', text: 'Token mis à jour : tes modifications en attente ont été envoyées.' });
    } catch (err) {
      setTokenMsg({ tone: 'error', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  async function importBackup(file: File) {
    setImportMsg(undefined);
    try {
      const incoming = parseDataset(JSON.parse(await file.text()));
      const n = incoming.associations.length;
      if (!confirm(`Remplacer toutes les données actuelles par cette sauvegarde (${n} associations) ? Cela s’applique à toute l’équipe.`)) return;
      const ops: Op[] = [];
      for (const c of COLLECTIONS) {
        for (const rec of data[c]) ops.push(del(c, rec.id));
        for (const rec of incoming[c]) ops.push(put(c, rec as never));
      }
      commit(ops);
      setImportMsg({ tone: 'info', text: `Sauvegarde importée : ${n} associations.` });
    } catch (err) {
      setImportMsg({ tone: 'error', text: err instanceof Error ? err.message : String(err) });
    }
  }

  return (
    <>
      <PageHeader title="Réglages" />
      <div className="grid gap-6 lg:grid-cols-2">
        <section>
          <SectionTitle>L’équipe</SectionTitle>
          <Card className="divide-y divide-slate-100">
            {data.team.map((m) => (
              <div key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                <Avatar name={m.nom} id={m.id} />
                {editing === m.id ? (
                  <form
                    className="flex flex-1 gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (editNom.trim()) commit(saveMember(editNom.trim(), m));
                      setEditing(undefined);
                    }}
                  >
                    <input className="field py-1" value={editNom} onChange={(e) => setEditNom(e.target.value)} autoFocus />
                    <Button type="submit" size="sm" variant="primary">
                      OK
                    </Button>
                  </form>
                ) : (
                  <>
                    <span className="flex-1 font-medium">
                      {m.nom}
                      {m.id === me?.id && <span className="ml-2 text-sm font-normal text-slate-500">(moi)</span>}
                    </span>
                    {m.id !== me?.id && (
                      <Button size="sm" variant="ghost" onClick={() => setMe(m.id)}>
                        C’est moi
                      </Button>
                    )}
                    <button
                      type="button"
                      className="p-1.5 text-slate-400 hover:text-slate-700"
                      aria-label="Renommer"
                      onClick={() => {
                        setEditing(m.id);
                        setEditNom(m.nom);
                      }}
                    >
                      <IconEdit className="size-4" />
                    </button>
                    {m.id !== me?.id && (
                      <button
                        type="button"
                        className="p-1.5 text-slate-400 hover:text-rose-600"
                        aria-label="Retirer"
                        onClick={() => {
                          if (confirm(`Retirer ${m.nom} de l’équipe ? Ses échanges et relances restent, sans nom.`)) commit(deleteMember(m));
                        }}
                      >
                        <IconTrash className="size-4" />
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
          </Card>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!nom.trim()) return;
              commit(saveMember(nom.trim()));
              setNom('');
            }}
          >
            <input className="field" placeholder="Prénom d’un nouveau membre" value={nom} onChange={(e) => setNom(e.target.value)} />
            <Button type="submit" disabled={!nom.trim()}>
              Ajouter
            </Button>
          </form>
          <p className="mt-2 text-sm text-slate-500">Un nouveau membre a aussi besoin d’un accès en écriture au dépôt GitHub et de la phrase de passe.</p>
        </section>

        <section>
          <SectionTitle>Synchronisation</SectionTitle>
          <Card className="space-y-3 p-4 text-sm">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              <dt className="text-slate-500">Dépôt</dt>
              <dd className="font-mono break-all">
                {config ? (
                  <a className="text-brand-700 underline" href={`https://github.com/${config.owner}/${config.repo}/commits/${config.branch}/${DATA_PATH}`} target="_blank" rel="noreferrer">
                    {config.owner}/{config.repo}/{DATA_PATH}
                  </a>
                ) : (
                  '—'
                )}
              </dd>
              <dt className="text-slate-500">Compte</dt>
              <dd>{config?.login ?? '—'}</dd>
              <dt className="text-slate-500">État</dt>
              <dd>
                {status.state === 'idle' && !status.pending && 'À jour'}
                {status.pending > 0 && `${status.pending} modification(s) en attente`}
                {status.lastSync && <span className="text-slate-500"> · synchro {relativeDay(status.lastSync)} à {new Date(status.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>}
              </dd>
            </dl>
            {status.error && <Banner tone={status.state === 'offline' ? 'warn' : 'error'}>{status.error}</Banner>}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void store.refresh()}>
                Récupérer les nouveautés
              </Button>
              {status.pending > 0 && (
                <Button size="sm" variant="primary" onClick={() => void store.flush()}>
                  Envoyer maintenant
                </Button>
              )}
            </div>
            <p className="text-slate-500">
              Chaque modification devient un commit chiffré dans le dépôt : l’historique GitHub sert aussi de sauvegarde. Les données s’actualisent toutes les minutes et à chaque retour sur l’onglet.
            </p>
          </Card>
        </section>

        <section>
          <SectionTitle>Token GitHub</SectionTitle>
          <Card className="p-4">
            <form onSubmit={changeToken} className="space-y-3">
              <p className="text-sm text-slate-600">
                À remplacer si les enregistrements échouent ou si le token a expiré. Les modifications en attente sur cet appareil sont conservées. Le plus simple :{' '}
                <a className="font-medium text-brand-700 underline" href="https://github.com/settings/tokens/new?scopes=public_repo&description=Prospection%20associations" target="_blank" rel="noreferrer">
                  un token classique
                </a>{' '}
                avec la portée <code>public_repo</code> (<code>repo</code> si le dépôt est privé).
              </p>
              <Field label="Nouveau token">
                <input type="password" className="field font-mono" value={token} onChange={(e) => setToken(e.target.value)} placeholder="ghp_… ou github_pat_…" autoComplete="off" spellCheck={false} />
              </Field>
              {tokenMsg && <Banner tone={tokenMsg.tone}>{tokenMsg.text}</Banner>}
              <Button type="submit" size="sm" variant="primary" disabled={!token.trim() || busy}>
                Vérifier et utiliser ce token
              </Button>
            </form>
          </Card>
        </section>

        <section>
          <SectionTitle>Phrase de passe de l’équipe</SectionTitle>
          <Card className="p-4">
            <form onSubmit={changePassphrase} className="space-y-3">
              <p className="text-sm text-slate-600">À changer si un membre quitte l’équipe ou si elle a fuité. Les anciennes versions du fichier, dans l’historique Git, restent chiffrées avec l’ancienne.</p>
              <Field label="Nouvelle phrase de passe">
                <input type="password" className="field" value={p1} onChange={(e) => setP1(e.target.value)} autoComplete="new-password" />
              </Field>
              <Field label="Confirmation">
                <input type="password" className="field" value={p2} onChange={(e) => setP2(e.target.value)} autoComplete="new-password" />
              </Field>
              {passMsg && <Banner tone={passMsg.tone}>{passMsg.text}</Banner>}
              <Button type="submit" disabled={!p1 || busy}>
                {busy ? 'Rechiffrement…' : 'Changer pour toute l’équipe'}
              </Button>
            </form>
          </Card>
        </section>

        <section>
          <SectionTitle>Sauvegarde</SectionTitle>
          <Card className="space-y-3 p-4 text-sm">
            <p className="text-slate-600">
              L’export contient toutes les données <b>en clair</b> (contacts compris). À garder en lieu sûr, ne pas partager.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => download(`prospection-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2))}>
                Exporter (JSON)
              </Button>
              <label className="inline-flex h-8 cursor-pointer items-center rounded-lg bg-white px-2.5 text-sm font-medium text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
                Importer une sauvegarde…
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void importBackup(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {importMsg && <Banner tone={importMsg.tone}>{importMsg.text}</Banner>}
          </Card>
        </section>

        <section>
          <SectionTitle>RGPD</SectionTitle>
          <Card className="space-y-2 p-4 text-sm text-slate-600">
            <p>
              Base légale : intérêt légitime (prospection B2B auprès des représentants des associations). Ne noter que ce qui est utile à la relation, rien de sensible
              (santé, opinions, religion…).
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Opposition : cocher « s’oppose à être recontacté·e » sur le contact, ou « ne plus solliciter » sur l’association.</li>
              <li>Droit d’accès : depuis la fiche du contact, « Copier ses données ».</li>
              <li>Droit à l’effacement : depuis la fiche du contact, « Supprimer ».</li>
              <li>Pensez à supprimer les prospects inactifs depuis plus de 3 ans.</li>
            </ul>
          </Card>
        </section>

        <section>
          <SectionTitle>Cet appareil</SectionTitle>
          <Card className="space-y-3 p-4 text-sm">
            <p className="text-slate-600">
              {isKeyRemembered() ? 'La clé de déchiffrement est mémorisée sur cet appareil.' : 'La clé sera oubliée à la fermeture de l’onglet.'} La déconnexion efface le token,
              la clé et le cache local.
            </p>
            <Button
              variant="danger"
              size="sm"
              onClick={() => {
                const pending = status.pending;
                if (pending && !confirm(`${pending} modification(s) ne sont pas encore envoyées et seront perdues. Se déconnecter quand même ?`)) return;
                void onLogout();
              }}
            >
              Se déconnecter de cet appareil
            </Button>
          </Card>
        </section>
      </div>
    </>
  );
}
