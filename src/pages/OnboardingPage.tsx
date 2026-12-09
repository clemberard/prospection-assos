import { useState, type FormEvent, type ReactNode } from 'react';
import { GithubApi, verifyConnection } from '../data/github/api';
import { guessRepoFromLocation, parseRepo, type GithubConfig } from '../data/github/config';
import { createDataFile, fetchDataFile } from '../data/crmStore';
import { emptyDataset } from '../data/schema';
import { deriveKey, randomSalt, unlock, type TeamKey } from '../lib/crypto';
import { newId, saveMember } from '../domain/actions';
import { useCrm } from '../store/CrmContext';
import { Avatar, Banner, Button, Card, Checkbox, Field } from '../components/ui';
import { IconLock, IconPlus, IconX } from '../components/Icons';

type Step = 'connect' | 'unlock' | 'create';

const MIN_PASSPHRASE = 12;

function Shell({ children, title, subtitle }: { children: ReactNode; title: string; subtitle?: ReactNode }) {
  return (
    <div className="min-h-dvh px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-lg">
        <div className="mb-6 flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="" className="size-10" />
          <div>
            <div className="font-semibold text-slate-900">Prospection associations</div>
            <div className="text-sm text-slate-500">Outil interne de l’équipe</div>
          </div>
        </div>
        <Card className="p-5 sm:p-7">
          <h1 className="text-xl font-bold text-slate-900">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </Card>
      </div>
    </div>
  );
}

export function OnboardingPage({
  initial,
  reason,
  onDone,
}: {
  initial?: GithubConfig;
  reason?: string;
  onDone: (config: GithubConfig, key: TeamKey, remember: boolean, me?: string) => Promise<void>;
}) {
  const [step, setStep] = useState<Step>('connect');
  const [repo, setRepo] = useState(initial ? `${initial.owner}/${initial.repo}` : guessRepoFromLocation(location));
  const [branch, setBranch] = useState(initial?.branch ?? 'main');
  const [token, setToken] = useState(initial?.token ?? '');
  const [config, setConfig] = useState<GithubConfig>();
  const [fileText, setFileText] = useState('');
  const [error, setError] = useState(reason ?? '');
  const [busy, setBusy] = useState(false);
  const [remember, setRemember] = useState(true);

  // Déverrouillage
  const [pass, setPass] = useState('');
  // Création
  const [pass2, setPass2] = useState('');
  const [names, setNames] = useState(['', '', '']);
  const [meIndex, setMeIndex] = useState(0);

  const run = (fn: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const connect = run(async () => {
    const parsed = parseRepo(repo);
    if (!parsed) throw new Error('Dépôt invalide : écris « propriétaire/nom-du-dépôt ».');
    const c: GithubConfig = { ...parsed, branch: branch.trim() || 'main', token: token.trim() };
    const info = await verifyConnection(c);
    if (!info.canWrite) throw new Error(`Le compte ${info.login} n’a pas le droit d’écrire sur ce dépôt. Demande à être ajouté comme collaborateur.`);
    const file = await fetchDataFile(new GithubApi(c));
    setConfig({ ...c, login: info.login });
    if (file) {
      setFileText(file.text);
      setStep('unlock');
    } else {
      setStep('create');
    }
  });

  const doUnlock = run(async () => {
    const { teamKey } = await unlock(fileText, pass);
    await onDone(config!, teamKey, remember);
  });

  const doCreate = run(async () => {
    if (pass.length < MIN_PASSPHRASE) throw new Error(`La phrase de passe doit faire au moins ${MIN_PASSPHRASE} caractères.`);
    if (pass !== pass2) throw new Error('Les deux phrases de passe ne correspondent pas.');
    const team = names.map((n) => n.trim()).filter(Boolean).map((nom) => ({ id: newId(), nom }));
    if (!team.length) throw new Error('Indique au moins un membre de l’équipe.');
    const me = team[Math.min(meIndex, team.length - 1)]!;
    const teamKey = await deriveKey(pass, randomSalt());
    await createDataFile(new GithubApi(config!), teamKey, emptyDataset(team));
    await onDone(config!, teamKey, remember, me.id);
  });

  if (step === 'unlock')
    return (
      <Shell title="Déverrouiller les données" subtitle={<>Connecté en tant que <b>{config?.login}</b>. Saisis la phrase de passe commune de l’équipe.</>}>
        <form onSubmit={doUnlock} className="space-y-4">
          <Field label="Phrase de passe de l’équipe">
            <input type="password" className="field" value={pass} onChange={(e) => setPass(e.target.value)} autoFocus autoComplete="current-password" />
          </Field>
          <Checkbox checked={remember} onChange={setRemember}>
            Se souvenir de moi sur cet appareil
          </Checkbox>
          {error && <Banner tone="error">{error}</Banner>}
          <div className="flex justify-between gap-2">
            <Button variant="ghost" onClick={() => setStep('connect')}>
              Retour
            </Button>
            <Button type="submit" variant="primary" disabled={!pass || busy}>
              <IconLock className="size-4" />
              {busy ? 'Déchiffrement…' : 'Déverrouiller'}
            </Button>
          </div>
        </form>
      </Shell>
    );

  if (step === 'create')
    return (
      <Shell
        title="Première utilisation"
        subtitle="Le dépôt ne contient pas encore de données. Choisis une phrase de passe commune : elle chiffre toutes les données. Transmets-la à tes collègues de vive voix ou par un canal sûr."
      >
        <form onSubmit={doCreate} className="space-y-4">
          <Field label="Phrase de passe" hint={`Au moins ${MIN_PASSPHRASE} caractères. Une phrase de 4 ou 5 mots est idéale. Elle ne peut pas être récupérée si elle est perdue.`}>
            <input type="password" className="field" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" autoFocus />
          </Field>
          <Field label="Confirmation">
            <input type="password" className="field" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" />
          </Field>
          <fieldset>
            <legend className="mb-1 text-sm font-medium text-slate-700">L’équipe (coche ton nom)</legend>
            <div className="space-y-2">
              {names.map((n, i) => (
                <div key={i} className="flex items-center gap-2">
                  <input type="radio" name="me" className="size-4 accent-brand-600" checked={meIndex === i} onChange={() => setMeIndex(i)} aria-label="C’est moi" />
                  <input className="field" placeholder={`Prénom ${i + 1}`} value={n} onChange={(e) => setNames(names.map((x, j) => (j === i ? e.target.value : x)))} />
                  {names.length > 1 && (
                    <button type="button" className="p-2 text-slate-400 hover:text-slate-700" onClick={() => setNames(names.filter((_, j) => j !== i))} aria-label="Retirer">
                      <IconX className="size-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <Button size="sm" variant="ghost" className="mt-2" onClick={() => setNames([...names, ''])}>
              <IconPlus className="size-4" /> Ajouter quelqu’un
            </Button>
          </fieldset>
          <Checkbox checked={remember} onChange={setRemember}>
            Se souvenir de moi sur cet appareil
          </Checkbox>
          {error && <Banner tone="error">{error}</Banner>}
          <div className="flex justify-between gap-2">
            <Button variant="ghost" onClick={() => setStep('connect')}>
              Retour
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? 'Création…' : 'Créer les données chiffrées'}
            </Button>
          </div>
        </form>
      </Shell>
    );

  return (
    <Shell title="Connexion" subtitle="Les données sont stockées, chiffrées, dans le dépôt GitHub du site. Chaque membre de l’équipe se connecte avec son propre token GitHub.">
      <form onSubmit={connect} className="space-y-4">
        <Field label="Dépôt GitHub">
          <input className="field" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="proprietaire/prospection-assos" autoCapitalize="off" spellCheck={false} />
        </Field>
        <Field
          label="Token GitHub"
          hint={
            <>
              <a className="font-medium text-brand-700 underline" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
                Créer un token
              </a>{' '}
              « fine-grained » : accès au seul dépôt du site, permission <b>Contents : Read and write</b>. Si tu es collaborateur du dépôt d’un autre compte
              et que GitHub ne te le propose pas,{' '}
              <a className="font-medium text-brand-700 underline" href="https://github.com/settings/tokens/new?scopes=public_repo&description=Prospection%20associations" target="_blank" rel="noreferrer">
                crée un token classique
              </a>{' '}
              (portée <code>public_repo</code>, ou <code>repo</code> si le dépôt est privé). Il reste sur cet appareil.
            </>
          }
        >
          <input type="password" className="field font-mono" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" autoComplete="off" spellCheck={false} />
        </Field>
        <details className="text-sm text-slate-600">
          <summary className="cursor-pointer">Options avancées</summary>
          <Field label="Branche" className="mt-2">
            <input className="field" value={branch} onChange={(e) => setBranch(e.target.value)} />
          </Field>
        </details>
        {error && <Banner tone="error">{error}</Banner>}
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={!token || busy}>
            {busy ? 'Vérification…' : 'Continuer'}
          </Button>
        </div>
      </form>
    </Shell>
  );
}

/** Cet appareil ne sait pas encore qui l'utilise. */
export function ChooseMePage() {
  const { data, setMe, commit } = useCrm();
  const [nom, setNom] = useState('');
  return (
    <Shell title="Qui es-tu ?" subtitle="Pour signer tes échanges et afficher tes relances. Ce choix reste sur cet appareil.">
      <div className="space-y-2">
        {data.team.map((m) => (
          <button key={m.id} type="button" onClick={() => setMe(m.id)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left ring-1 ring-slate-200 hover:bg-slate-50">
            <Avatar name={m.nom} id={m.id} />
            <span className="font-medium">{m.nom}</span>
          </button>
        ))}
      </div>
      <form
        className="mt-5 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!nom.trim()) return;
          const ops = saveMember(nom.trim());
          commit(ops);
          setMe((ops[0] as { rec: { id: string } }).rec.id);
        }}
      >
        <input className="field" placeholder="Je ne suis pas dans la liste : mon prénom" value={nom} onChange={(e) => setNom(e.target.value)} />
        <Button type="submit" disabled={!nom.trim()}>
          Ajouter
        </Button>
      </form>
    </Shell>
  );
}
