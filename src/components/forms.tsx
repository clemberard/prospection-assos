import { useMemo, useState, type FormEvent } from 'react';
import {
  ETAPES,
  ETAPE_LABEL,
  PREFERENCES,
  PREFERENCE_LABEL,
  RESSENTIS,
  RESSENTI_LABEL,
  ROLES,
  TYPES_ECHANGE,
  TYPE_ECHANGE_ICONE,
  TYPE_ECHANGE_LABEL,
  type Contact,
  type Echange,
  type Etape,
  type Preference,
  type Ressenti,
  type Tache,
  type TypeEchange,
} from '../data/schema';
import { deleteContact, deleteEchange, deleteTache, exportContactData, saveContact, saveEchange, saveTache } from '../domain/actions';
import { addDays, toDay, toLocalDateTime } from '../lib/dates';
import { useCrm } from '../store/CrmContext';
import { Banner, Button, Checkbox, Field, Modal, cx } from './ui';

function Chips<T extends string>({ value, options, onChange, label }: { value?: T; options: readonly T[]; onChange: (v: T) => void; label: (v: T) => string }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => onChange(o)}
          className={cx(
            'rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition',
            value === o ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50',
          )}
        >
          {label(o)}
        </button>
      ))}
    </div>
  );
}

const QUICK_DELAYS = [
  { label: '+3 j', days: 3 },
  { label: '+1 sem.', days: 7 },
  { label: '+2 sem.', days: 14 },
  { label: '+1 mois', days: 30 },
];

function DueDateInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const today = toDay();
  return (
    <div className="space-y-2">
      <input type="date" className="field" aria-label="Date" value={value} onChange={(e) => onChange(e.target.value)} required />
      <div className="flex flex-wrap gap-1.5">
        {QUICK_DELAYS.map((q) => (
          <button key={q.days} type="button" className="rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200" onClick={() => onChange(addDays(today, q.days))}>
            {q.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function MemberSelect({ value, onChange, allowNone = true }: { value?: string; onChange: (v?: string) => void; allowNone?: boolean }) {
  const { data } = useCrm();
  return (
    <select className="field" value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
      {allowNone && <option value="">Personne</option>}
      {data.team.map((m) => (
        <option key={m.id} value={m.id}>
          {m.nom}
        </option>
      ))}
    </select>
  );
}

export function AssociationSelect({ value, onChange, optional = false, exclude }: { value: string; onChange: (v: string) => void; optional?: boolean; exclude?: string[] }) {
  const { data } = useCrm();
  const sorted = useMemo(
    () => [...data.associations].filter((a) => !exclude?.includes(a.id)).sort((a, b) => a.nom.localeCompare(b.nom, 'fr')),
    [data.associations, exclude],
  );
  return (
    <select className="field" value={value} onChange={(e) => onChange(e.target.value)} required={!optional}>
      <option value="" disabled={!optional}>
        {optional ? 'Aucune association' : 'Choisir une association…'}
      </option>
      {sorted.map((a) => (
        <option key={a.id} value={a.id}>
          {a.nom}
          {a.ville ? ` (${a.ville})` : ''}
        </option>
      ))}
    </select>
  );
}

// ------------------------------------------------------------- échange

export function EchangeModal({ open, onClose, associationId, existing }: { open: boolean; onClose: () => void; associationId?: string; existing?: Echange }) {
  return (
    <Modal open={open} onClose={onClose} title={existing ? 'Modifier l’échange' : 'Nouvel échange'}>
      {open && <EchangeForm associationId={associationId} existing={existing} onDone={onClose} />}
    </Modal>
  );
}

function EchangeForm({ associationId, existing, onDone }: { associationId?: string; existing?: Echange; onDone: () => void }) {
  const { data, idx, me, commit } = useCrm();
  const [assoId, setAssoId] = useState(existing?.associationId ?? associationId ?? '');
  const [date, setDate] = useState(existing?.date ?? toLocalDateTime());
  const [type, setType] = useState<TypeEchange>(existing?.type ?? 'appel');
  const [sens, setSens] = useState<'sortant' | 'entrant'>(existing?.sens ?? 'sortant');
  const [contactId, setContactId] = useState(existing?.contactId ?? '');
  const [resume, setResume] = useState(existing?.resume ?? '');
  const [ressenti, setRessenti] = useState<Ressenti | undefined>(existing?.ressenti);
  const [liens, setLiens] = useState((existing?.liens ?? []).join('\n'));
  const [etape, setEtape] = useState<Etape | ''>('');
  const [withRelance, setWithRelance] = useState(false);
  const [relanceDate, setRelanceDate] = useState(addDays(toDay(), 7));
  const [relanceTitre, setRelanceTitre] = useState('Relancer');
  const [relanceQui, setRelanceQui] = useState(me?.id);

  const asso = data.associations.find((a) => a.id === assoId);
  const contacts = idx.contacts.get(assoId) ?? [];

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!assoId) return;
    commit(
      saveEchange(
        data,
        {
          associationId: assoId,
          date,
          type,
          sens,
          contactId: contactId || undefined,
          auteurId: existing?.auteurId ?? me?.id,
          resume: resume.trim(),
          ressenti,
          liens: liens.split('\n').map((l) => l.trim()).filter(Boolean),
          nouvelleEtape: etape || undefined,
          relance: withRelance ? { echeance: relanceDate, titre: relanceTitre.trim() || 'Relancer', assigneId: relanceQui } : undefined,
        },
        me?.id,
        existing,
      ),
    );
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {!associationId && !existing && (
        <Field label="Association">
          <AssociationSelect value={assoId} onChange={setAssoId} />
        </Field>
      )}
      {asso?.nePasContacter && <Banner tone="warn">Cette association a demandé à ne plus être sollicitée.</Banner>}
      <Field label="Type" group>
        <Chips value={type} options={TYPES_ECHANGE} onChange={setType} label={(t) => `${TYPE_ECHANGE_ICONE[t]} ${TYPE_ECHANGE_LABEL[t]}`} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date et heure">
          <input type="datetime-local" className="field" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="Sens">
          <select className="field" value={sens} onChange={(e) => setSens(e.target.value as 'sortant' | 'entrant')}>
            <option value="sortant">Nous les avons contactés</option>
            <option value="entrant">Ils nous ont contactés</option>
          </select>
        </Field>
      </div>
      {contacts.length > 0 && (
        <Field label="Avec">
          <select className="field" value={contactId} onChange={(e) => setContactId(e.target.value)}>
            <option value="">—</option>
            {contacts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nom}
                {c.role ? ` · ${c.role}` : ''}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Compte rendu">
        <textarea className="field min-h-28" value={resume} onChange={(e) => setResume(e.target.value)} placeholder="Ce qui s’est dit, besoins, objections, prochaine étape…" required />
      </Field>
      <Field label="Ressenti" group>
        <Chips value={ressenti} options={RESSENTIS} onChange={(r) => setRessenti(r === ressenti ? undefined : r)} label={(r) => RESSENTI_LABEL[r]} />
      </Field>
      <Field label="Liens (un par ligne)" hint="Document partagé, devis, email archivé…">
        <textarea className="field min-h-16 font-mono text-sm" value={liens} onChange={(e) => setLiens(e.target.value)} placeholder="https://…" />
      </Field>
      {!existing && asso && (
        <div className="space-y-3 rounded-lg bg-slate-50 p-3">
          <Field label={`Étape (actuellement : ${ETAPE_LABEL[asso.etape]})`}>
            <select className="field" value={etape} onChange={(e) => setEtape(e.target.value as Etape | '')}>
              <option value="">Ne pas changer</option>
              {ETAPES.filter((x) => x !== asso.etape).map((x) => (
                <option key={x} value={x}>
                  Passer à « {ETAPE_LABEL[x]} »
                </option>
              ))}
            </select>
          </Field>
          <Checkbox checked={withRelance} onChange={setWithRelance}>
            Programmer une relance
          </Checkbox>
          {withRelance && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Quoi" className="sm:col-span-2">
                <input className="field" value={relanceTitre} onChange={(e) => setRelanceTitre(e.target.value)} />
              </Field>
              <Field label="Quand" group>
                <DueDateInput value={relanceDate} onChange={setRelanceDate} />
              </Field>
              <Field label="Qui">
                <MemberSelect value={relanceQui} onChange={setRelanceQui} />
              </Field>
            </div>
          )}
        </div>
      )}
      <div className="flex items-center justify-between gap-2 pt-1">
        {existing ? (
          <Button
            variant="danger"
            onClick={() => {
              if (confirm('Supprimer cet échange ?')) {
                commit(deleteEchange(existing));
                onDone();
              }
            }}
          >
            Supprimer
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" variant="primary" disabled={!assoId || !resume.trim()}>
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------- relance

export function TacheModal({
  open,
  onClose,
  associationId,
  reunionId,
  existing,
}: {
  open: boolean;
  onClose: () => void;
  associationId?: string;
  /** Action décidée en réunion : l'association devient facultative. */
  reunionId?: string;
  existing?: Tache;
}) {
  const isAction = !!(reunionId ?? existing?.reunionId);
  const title = existing ? (isAction ? 'Modifier l’action' : 'Modifier la relance') : isAction ? 'Nouvelle action' : 'Nouvelle relance';
  return (
    <Modal open={open} onClose={onClose} title={title}>
      {open && <TacheForm associationId={associationId} reunionId={reunionId} existing={existing} onDone={onClose} />}
    </Modal>
  );
}

function TacheForm({ associationId, reunionId, existing, onDone }: { associationId?: string; reunionId?: string; existing?: Tache; onDone: () => void }) {
  const { me, commit } = useCrm();
  const reunion = reunionId ?? existing?.reunionId;
  const [assoId, setAssoId] = useState(existing?.associationId ?? associationId ?? '');
  const [titre, setTitre] = useState(existing?.titre ?? (reunion ? '' : 'Relancer'));
  const [echeance, setEcheance] = useState(existing?.echeance ?? addDays(toDay(), 7));
  const [assigneId, setAssigneId] = useState(existing ? existing.assigneId : me?.id);

  function submit(e: FormEvent) {
    e.preventDefault();
    commit(
      saveTache(
        { associationId: assoId || undefined, reunionId: reunion, titre: titre.trim(), echeance, assigneId, faite: existing?.faite, faiteLe: existing?.faiteLe, faitePar: existing?.faitePar },
        me?.id,
        existing,
      ),
    );
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {!associationId && (!existing || reunion) && (
        <Field label="Association">
          <AssociationSelect value={assoId} onChange={setAssoId} optional={!!reunion} />
        </Field>
      )}
      <Field label="Quoi">
        <input className="field" value={titre} onChange={(e) => setTitre(e.target.value)} required autoFocus placeholder={reunion ? 'Mettre à jour la plaquette, préparer le forum…' : undefined} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Échéance" group>
          <DueDateInput value={echeance} onChange={setEcheance} />
        </Field>
        <Field label="Qui">
          <MemberSelect value={assigneId} onChange={setAssigneId} />
        </Field>
      </div>
      <div className="flex items-center justify-between gap-2 pt-1">
        {existing ? (
          <Button
            variant="danger"
            onClick={() => {
              commit(deleteTache(existing));
              onDone();
            }}
          >
            Supprimer
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" variant="primary" disabled={(!assoId && !reunion) || !titre.trim()}>
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------- contact

export function ContactModal({ open, onClose, associationId, existing }: { open: boolean; onClose: () => void; associationId: string; existing?: Contact }) {
  return (
    <Modal open={open} onClose={onClose} title={existing ? 'Modifier le contact' : 'Nouveau contact'}>
      {open && <ContactForm associationId={associationId} existing={existing} onDone={onClose} />}
    </Modal>
  );
}

function ContactForm({ associationId, existing, onDone }: { associationId: string; existing?: Contact; onDone: () => void }) {
  const { data, me, commit } = useCrm();
  const [nom, setNom] = useState(existing?.nom ?? '');
  const [role, setRole] = useState(existing?.role ?? '');
  const [email, setEmail] = useState(existing?.email ?? '');
  const [telephone, setTelephone] = useState(existing?.telephone ?? '');
  const [preference, setPreference] = useState<Preference>(existing?.preference ?? 'indifferent');
  const [principal, setPrincipal] = useState(existing?.principal ?? false);
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [nePasContacter, setNePasContacter] = useState(existing?.nePasContacter ?? false);
  const [copied, setCopied] = useState(false);

  function submit(e: FormEvent) {
    e.preventDefault();
    commit(
      saveContact(
        {
          associationId,
          nom: nom.trim(),
          role: role || undefined,
          email: email.trim() || undefined,
          telephone: telephone.trim() || undefined,
          preference: preference === 'indifferent' ? undefined : preference,
          principal: principal || undefined,
          notes: notes.trim() || undefined,
          nePasContacter: nePasContacter || undefined,
        },
        existing,
        me?.id,
      ),
    );
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Prénom et nom">
          <input className="field" value={nom} onChange={(e) => setNom(e.target.value)} required autoFocus />
        </Field>
        <Field label="Rôle">
          <input className="field" list="roles" value={role} onChange={(e) => setRole(e.target.value)} placeholder="Président·e, trésorier·e…" />
          <datalist id="roles">
            {ROLES.map((r) => (
              <option key={r} value={r} />
            ))}
          </datalist>
        </Field>
        <Field label="Email">
          <input type="email" className="field" value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="off" />
        </Field>
        <Field label="Téléphone">
          <input type="tel" className="field" value={telephone} onChange={(e) => setTelephone(e.target.value)} />
        </Field>
      </div>
      <Field label="Préfère être contacté·e par" group>
        <Chips value={preference} options={PREFERENCES} onChange={setPreference} label={(p) => PREFERENCE_LABEL[p]} />
      </Field>
      <Field label="Notes">
        <textarea className="field min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Disponibilités, sensibilité au sujet…" />
      </Field>
      <div className="space-y-2">
        <Checkbox checked={principal} onChange={setPrincipal}>
          Contact principal
        </Checkbox>
        <Checkbox checked={nePasContacter} onChange={setNePasContacter}>
          S’oppose à être recontacté·e (RGPD)
        </Checkbox>
      </div>
      {existing && (
        <div className="flex flex-wrap gap-2 rounded-lg bg-slate-50 p-3 text-sm">
          <span className="w-full text-slate-600">Droits RGPD de cette personne :</span>
          <Button
            size="sm"
            onClick={() => {
              void navigator.clipboard.writeText(exportContactData(data, existing)).then(() => setCopied(true));
            }}
          >
            {copied ? 'Copié ✓' : 'Copier ses données (droit d’accès)'}
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() => {
              if (confirm(`Supprimer définitivement ${existing.nom} ? Son nom sera retiré des échanges.`)) {
                commit(deleteContact(data, existing));
                onDone();
              }
            }}
          >
            Supprimer (droit à l’effacement)
          </Button>
        </div>
      )}
      <div className="flex justify-end pt-1">
        <Button type="submit" variant="primary" disabled={!nom.trim()}>
          Enregistrer
        </Button>
      </div>
    </form>
  );
}
