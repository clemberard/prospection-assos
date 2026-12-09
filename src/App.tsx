import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { CrmStore, NoDataFileError, fetchDataFile } from './data/crmStore';
import type { GithubConfig } from './data/github/config';
import { GithubApi, isGithubError } from './data/github/api';
import { exportKey, importKey, unlock, type TeamKey } from './lib/crypto';
import { IndexedDbKV } from './lib/kv';
import { CrmProvider, useCrm } from './store/CrmContext';
import { clearSession, forgetKey, isKeyRemembered, loadConfig, loadMe, loadStoredKey, saveConfig, saveMe, saveStoredKey } from './store/session';
import { Layout } from './components/Layout';
import { Banner, Button } from './components/ui';
import { OnboardingPage, ChooseMePage } from './pages/OnboardingPage';
import { HomePage } from './pages/HomePage';
import { AssociationsPage } from './pages/AssociationsPage';
import { AssociationPage } from './pages/AssociationPage';
import { AssociationFormPage } from './pages/AssociationFormPage';
import { PipelinePage } from './pages/PipelinePage';
import { TasksPage } from './pages/TasksPage';
import { SettingsPage } from './pages/SettingsPage';
import { ActivityPage } from './pages/ActivityPage';
import { MorePage } from './pages/MorePage';
import { DashboardPage } from './pages/DashboardPage';
import { ModelesPage } from './pages/ModelesPage';
import { RetoursPage } from './pages/RetoursPage';
import { ReunionPage, ReunionsPage } from './pages/ReunionsPage';

const kv = new IndexedDbKV();

type Boot =
  | { step: 'setup'; config?: GithubConfig; reason?: string }
  | { step: 'loading' }
  | { step: 'error'; message: string }
  | { step: 'ready'; store: CrmStore };

export default function App() {
  const [boot, setBoot] = useState<Boot>(() => (loadConfig() && loadStoredKey() ? { step: 'loading' } : { step: 'setup', config: loadConfig() }));
  const [meId, setMeId] = useState(loadMe);

  const open = useCallback(async (config: GithubConfig, teamKey: TeamKey) => {
    setBoot({ step: 'loading' });
    const store = new CrmStore(config, teamKey, { kv, author: config.login });
    try {
      await store.load();
      setBoot({ step: 'ready', store });
    } catch (e) {
      if (e instanceof Error && e.name === 'WrongPassphraseError') {
        forgetKey();
        setBoot({ step: 'setup', config, reason: 'La phrase de passe a changé. Saisis la nouvelle.' });
      } else if (e instanceof NoDataFileError) {
        forgetKey();
        setBoot({ step: 'setup', config, reason: 'Le fichier de données est introuvable dans le dépôt.' });
      } else if (isGithubError(e, 'auth') || isGithubError(e, 'not-found') || isGithubError(e, 'forbidden')) {
        setBoot({ step: 'setup', config: { ...config, token: '' }, reason: e.message });
      } else {
        setBoot({ step: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    }
  }, []);

  // Démarrage avec une session mémorisée.
  useEffect(() => {
    if (boot.step !== 'loading') return;
    const config = loadConfig();
    const stored = loadStoredKey();
    if (!config || !stored) return setBoot({ step: 'setup', config });
    void importKey(stored).then((k) => open(config, k));
  }, []);

  const onConnected = useCallback(
    async (config: GithubConfig, teamKey: TeamKey, remember: boolean, me?: string) => {
      saveConfig(config);
      saveStoredKey(await exportKey(teamKey), remember);
      if (me) {
        saveMe(me);
        setMeId(me);
      }
      await open(config, teamKey);
    },
    [open],
  );

  const setMe = useCallback((id: string) => {
    saveMe(id);
    setMeId(id);
  }, []);

  const logout = useCallback(async () => {
    if (boot.step === 'ready') await boot.store.clearLocal();
    clearSession();
    setMeId(undefined);
    setBoot({ step: 'setup' });
  }, [boot]);

  if (boot.step === 'setup') return <OnboardingPage initial={boot.config} reason={boot.reason} onDone={onConnected} />;
  if (boot.step === 'loading')
    return (
      <div className="grid min-h-dvh place-items-center text-slate-500">
        <div className="flex items-center gap-3">
          <span className="size-5 animate-spin rounded-full border-2 border-slate-300 border-t-brand-600" />
          Chargement et déchiffrement…
        </div>
      </div>
    );
  if (boot.step === 'error')
    return (
      <div className="mx-auto max-w-md space-y-4 p-6 pt-20">
        <Banner tone="error">{boot.message}</Banner>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => location.reload()}>
            Réessayer
          </Button>
          <Button onClick={() => void logout()}>Se reconnecter</Button>
        </div>
      </div>
    );

  return (
    <CrmProvider store={boot.store} meId={meId} setMe={setMe}>
      <Ready onLogout={logout} />
    </CrmProvider>
  );
}

function Ready({ onLogout }: { onLogout: () => Promise<void> }) {
  const { me, status } = useCrm();
  if (!me) return <ChooseMePage />;
  return (
    <>
      {status.locked && <LockedBanner />}
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<HomePage />} />
          <Route path="associations" element={<AssociationsPage />} />
          <Route path="associations/nouvelle" element={<AssociationFormPage />} />
          <Route path="associations/:id" element={<AssociationPage />} />
          <Route path="associations/:id/modifier" element={<AssociationFormPage />} />
          <Route path="pipeline" element={<PipelinePage />} />
          <Route path="relances" element={<TasksPage />} />
          <Route path="tableau-de-bord" element={<DashboardPage />} />
          <Route path="activite" element={<ActivityPage />} />
          <Route path="reunions" element={<ReunionsPage />} />
          <Route path="reunions/:id" element={<ReunionPage />} />
          <Route path="retours" element={<RetoursPage />} />
          <Route path="modeles" element={<ModelesPage />} />
          <Route path="plus" element={<MorePage />} />
          <Route path="reglages" element={<SettingsPage onLogout={onLogout} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </>
  );
}

/** Un collègue a changé la phrase de passe : on demande la nouvelle sans perdre les modifications en attente. */
function LockedBanner() {
  const { store } = useCrm();
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const config = loadConfig()!;
      const file = await fetchDataFile(new GithubApi(config));
      if (!file) throw new Error('Fichier introuvable.');
      const { teamKey } = await unlock(file.text, pass);
      saveStoredKey(await exportKey(teamKey), isKeyRemembered());
      await store.unlockWith(teamKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="fixed inset-x-0 top-0 z-50 flex flex-wrap items-center gap-2 bg-amber-100 px-4 py-2.5 text-sm text-amber-950 shadow">
      <span className="font-medium">La phrase de passe de l’équipe a changé.</span>
      <input type="password" className="field max-w-xs py-1" placeholder="Nouvelle phrase de passe" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus />
      <Button type="submit" variant="primary" size="sm" disabled={!pass || busy}>
        Déverrouiller
      </Button>
      {error && <span className="text-rose-700">{error}</span>}
    </form>
  );
}
