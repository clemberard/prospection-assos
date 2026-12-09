import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ETAPES, ETAPE_LABEL, MOTIFS_PERTE, SECTEURS, SOURCES, TAILLES, type Association, type Etape } from '../data/schema';
import { createAssociation, deleteAssociation, updateAssociation } from '../domain/actions';
import { normalize } from '../domain/crm';
import { useCrm } from '../store/CrmContext';
import { Banner, Button, Card, Checkbox, EmptyState, Field, PageHeader } from '../components/ui';

type FormState = Omit<Association, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'historiqueEtapes'>;

const OUTILS = ['Aucun', 'Excel / Google Sheets', 'Papier', 'HelloAsso', 'AssoConnect', 'Assoc’Up', 'Basicompta', 'Logiciel maison'];

export function AssociationFormPage() {
  const { id } = useParams();
  const { data, me, commit } = useCrm();
  const navigate = useNavigate();
  const existing = id ? data.associations.find((a) => a.id === id) : undefined;

  const [f, setF] = useState<FormState>(() => {
    if (existing) {
      const { id: _i, createdAt: _c, updatedAt: _u, createdBy: _b, historiqueEtapes: _h, ...rest } = existing;
      return rest;
    }
    return { nom: '', etape: 'a_contacter', responsableId: me?.id };
  });
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((prev) => ({ ...prev, [k]: v }));
  const text = (k: keyof FormState) => ({
    value: (f[k] as string | undefined) ?? '',
    onChange: (e: { target: { value: string } }) => set(k, (e.target.value || undefined) as never),
  });

  // Doublons possibles : même nom (sans accents) ou même n° RNA / SIRET.
  const doublons = useMemo(() => {
    const n = normalize(f.nom);
    if (n.length < 3 && !f.rna && !f.siret) return [];
    return data.associations.filter(
      (a) =>
        a.id !== existing?.id &&
        ((n.length >= 3 && (normalize(a.nom).includes(n) || n.includes(normalize(a.nom)))) || (f.rna && a.rna === f.rna) || (f.siret && a.siret === f.siret)),
    );
  }, [f.nom, f.rna, f.siret, data.associations, existing?.id]);

  if (id && !existing) return <EmptyState title="Association introuvable" action={<Link to="/associations">Retour à la liste</Link>} />;

  function submit(e: FormEvent) {
    e.preventDefault();
    const clean = { ...f, nom: f.nom.trim(), motifPerte: f.etape === 'perdu' ? f.motifPerte : undefined };
    if (existing) {
      // Seuls les champs modifiés : un collègue qui édite un autre champ en même temps garde son changement.
      const changed = Object.fromEntries(
        Object.entries(clean).filter(([k, v]) => (v || undefined) !== (existing[k as keyof Association] || undefined)),
      ) as Partial<FormState>;
      if (Object.keys(changed).length) commit(updateAssociation(existing, changed, me?.id));
      navigate(`/associations/${existing.id}`);
    } else {
      const { id: newId, ops } = createAssociation(clean, me?.id);
      commit(ops);
      navigate(`/associations/${newId}`, { replace: true });
    }
  }

  return (
    <>
      <PageHeader title={existing ? `Modifier ${existing.nom}` : 'Nouvelle association'} back={existing ? `/associations/${existing.id}` : '/associations'} />
      <form onSubmit={submit} className="space-y-5 lg:max-w-3xl">
        <Card className="space-y-4 p-4 sm:p-5">
          <h2 className="font-semibold text-slate-900">Identité</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nom" className="sm:col-span-2">
              <input className="field" {...text('nom')} required autoFocus={!existing} />
            </Field>
            <Field label="Sigle">
              <input className="field" {...text('sigle')} />
            </Field>
            <Field label="N° RNA" hint="W123456789 : sur le Journal officiel ou data.gouv.fr">
              <input className="field font-mono" {...text('rna')} autoCapitalize="characters" />
            </Field>
            <Field label="SIRET">
              <input className="field font-mono" {...text('siret')} inputMode="numeric" />
            </Field>
          </div>
          {doublons.length > 0 && (
            <Banner tone="warn">
              Existe peut-être déjà :{' '}
              {doublons.slice(0, 3).map((d, i) => (
                <span key={d.id}>
                  {i > 0 && ', '}
                  <Link to={`/associations/${d.id}`} className="font-medium underline">
                    {d.nom}
                  </Link>
                  {d.ville && ` (${d.ville})`}
                </span>
              ))}
            </Banner>
          )}
        </Card>

        <Card className="space-y-4 p-4 sm:p-5">
          <h2 className="font-semibold text-slate-900">Activité et localisation</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Secteur">
              <input className="field" list="secteurs" {...text('secteur')} />
              <datalist id="secteurs">
                {SECTEURS.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Field>
            <Field label="Taille (adhérents)">
              <select className="field" {...text('taille')}>
                <option value="">—</option>
                {TAILLES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Ville">
              <input className="field" {...text('ville')} />
            </Field>
            <Field label="Code postal">
              <input className="field" {...text('codePostal')} inputMode="numeric" />
            </Field>
          </div>
        </Card>

        <Card className="space-y-4 p-4 sm:p-5">
          <h2 className="font-semibold text-slate-900">Coordonnées générales</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Site web">
              <input className="field" {...text('siteWeb')} placeholder="monasso.fr" autoCapitalize="off" />
            </Field>
            <Field label="Email">
              <input type="email" className="field" {...text('email')} autoCapitalize="off" />
            </Field>
            <Field label="Téléphone">
              <input type="tel" className="field" {...text('telephone')} />
            </Field>
          </div>
          <p className="text-xs text-slate-500">Les personnes (président·e, trésorier·e…) s’ajoutent dans la fiche, rubrique Contacts.</p>
        </Card>

        <Card className="space-y-4 p-4 sm:p-5">
          <h2 className="font-semibold text-slate-900">Prospection</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Étape">
              <select className="field" value={f.etape} onChange={(e) => set('etape', e.target.value as Etape)}>
                {ETAPES.map((e) => (
                  <option key={e} value={e}>
                    {ETAPE_LABEL[e]}
                  </option>
                ))}
              </select>
            </Field>
            {f.etape === 'perdu' && (
              <Field label="Motif">
                <select className="field" {...text('motifPerte')}>
                  <option value="">—</option>
                  {MOTIFS_PERTE.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </Field>
            )}
            <Field label="Responsable">
              <select className="field" {...text('responsableId')}>
                <option value="">Personne</option>
                {data.team.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nom}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Comment on l’a connue">
              <select className="field" {...text('source')}>
                <option value="">—</option>
                {SOURCES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
            <Field label="Outil de gestion actuel">
              <input className="field" list="outils" {...text('outilActuel')} />
              <datalist id="outils">
                {OUTILS.map((o) => (
                  <option key={o} value={o} />
                ))}
              </datalist>
            </Field>
          </div>
          <Field label="Notes">
            <textarea className="field min-h-24" {...text('notes')} placeholder="Contexte, besoins repérés, budget…" />
          </Field>
          <Checkbox checked={!!f.nePasContacter} onChange={(v) => set('nePasContacter', v || undefined)}>
            Ne plus solliciter cette association (opposition RGPD)
          </Checkbox>
        </Card>

        <div className="flex items-center justify-between gap-2">
          {existing ? (
            <Button
              variant="danger"
              onClick={() => {
                if (confirm(`Supprimer « ${existing.nom} » avec ses contacts, échanges et relances ? C’est définitif.`)) {
                  commit(deleteAssociation(data, existing.id));
                  navigate('/associations', { replace: true });
                }
              }}
            >
              Supprimer
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button onClick={() => navigate(-1)}>Annuler</Button>
            <Button type="submit" variant="primary" disabled={!f.nom.trim()}>
              Enregistrer
            </Button>
          </div>
        </div>
      </form>
    </>
  );
}
