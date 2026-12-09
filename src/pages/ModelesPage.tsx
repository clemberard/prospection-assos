import { useRef, useState, type FormEvent } from 'react';
import type { Modele } from '../data/schema';
import { deleteModele, saveModele } from '../domain/actions';
import { VARIABLES, fillTemplate } from '../domain/templates';
import { useCrm } from '../store/CrmContext';
import { Button, Card, EmptyState, Field, Modal, PageHeader } from '../components/ui';
import { IconPlus } from '../components/Icons';

const EXEMPLE = { prenom: 'Marie', contact: 'Marie Durand', association: 'Théâtre des Éclats', ville: 'Lyon' };

export function ModelesPage() {
  const { data } = useCrm();
  const [modal, setModal] = useState<{ existing?: Modele } | null>(null);
  const sorted = [...data.modeles].sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  return (
    <>
      <PageHeader
        title="Modèles d’emails"
        subtitle="Partagés avec l’équipe. On les utilise depuis la fiche d’une association, à côté de chaque contact."
        actions={
          <Button variant="primary" onClick={() => setModal({})}>
            <IconPlus className="size-4" /> Modèle
          </Button>
        }
      />
      {!sorted.length ? (
        <EmptyState title="Aucun modèle" action={<Button variant="primary" onClick={() => setModal({})}>Créer un modèle</Button>}>
          Premier contact, relance, après la démo… pour écrire vite et de façon cohérente.
        </EmptyState>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {sorted.map((m) => (
            <button key={m.id} type="button" onClick={() => setModal({ existing: m })} className="text-left">
              <Card className="h-full p-4 transition hover:ring-brand-500/40">
                <div className="font-semibold text-slate-900">{m.nom}</div>
                <div className="mt-0.5 truncate text-sm text-slate-600">Objet : {m.sujet || '—'}</div>
                <p className="mt-2 line-clamp-3 text-sm whitespace-pre-wrap text-slate-500">{m.corps}</p>
              </Card>
            </button>
          ))}
        </div>
      )}
      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.existing ? 'Modifier le modèle' : 'Nouveau modèle'}>
        {modal && <ModeleForm existing={modal.existing} onDone={() => setModal(null)} />}
      </Modal>
    </>
  );
}

function ModeleForm({ existing, onDone }: { existing?: Modele; onDone: () => void }) {
  const { me, commit } = useCrm();
  const [nom, setNom] = useState(existing?.nom ?? '');
  const [sujet, setSujet] = useState(existing?.sujet ?? '');
  const [corps, setCorps] = useState(existing?.corps ?? 'Bonjour {{prenom}},\n\n\n\nBien cordialement,\n{{moi}}');
  const [preview, setPreview] = useState(false);
  const last = useRef<'sujet' | 'corps'>('corps');
  const corpsRef = useRef<HTMLTextAreaElement>(null);
  const sujetRef = useRef<HTMLInputElement>(null);

  function insert(key: string) {
    const token = `{{${key}}}`;
    const el = last.current === 'sujet' ? sujetRef.current : corpsRef.current;
    const value = last.current === 'sujet' ? sujet : corps;
    const set = last.current === 'sujet' ? setSujet : setCorps;
    const pos = el?.selectionStart ?? value.length;
    set(value.slice(0, pos) + token + value.slice(el?.selectionEnd ?? pos));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(pos + token.length, pos + token.length);
    });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    commit(saveModele({ nom: nom.trim(), sujet, corps }, existing));
    onDone();
  }

  const vars = { ...EXEMPLE, moi: me?.nom };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Nom du modèle">
        <input className="field" value={nom} onChange={(e) => setNom(e.target.value)} required placeholder="Relance après le forum" />
      </Field>
      <Field label="Objet">
        <input ref={sujetRef} className="field" value={sujet} onChange={(e) => setSujet(e.target.value)} onFocus={() => (last.current = 'sujet')} />
      </Field>
      <Field label="Message">
        <textarea ref={corpsRef} className="field min-h-56" value={corps} onChange={(e) => setCorps(e.target.value)} onFocus={() => (last.current = 'corps')} />
      </Field>
      <div>
        <div className="mb-1 text-sm font-medium text-slate-700">Insérer une variable</div>
        <div className="flex flex-wrap gap-1.5">
          {VARIABLES.map((v) => (
            <button key={v.key} type="button" onClick={() => insert(v.key)} className="rounded-md bg-slate-100 px-2 py-1 font-mono text-xs text-slate-700 hover:bg-slate-200" title={v.label}>
              {`{{${v.key}}}`}
            </button>
          ))}
        </div>
      </div>
      <button type="button" className="text-sm font-medium text-brand-700" onClick={() => setPreview(!preview)}>
        {preview ? 'Masquer l’aperçu' : 'Aperçu avec un exemple'}
      </button>
      {preview && (
        <div className="rounded-lg bg-slate-50 p-3 text-sm ring-1 ring-slate-200">
          <div className="font-medium text-slate-800">{fillTemplate(sujet, vars)}</div>
          <p className="mt-2 whitespace-pre-wrap text-slate-700">{fillTemplate(corps, vars)}</p>
        </div>
      )}
      <div className="flex items-center justify-between gap-2 pt-1">
        {existing ? (
          <Button
            variant="danger"
            onClick={() => {
              if (confirm(`Supprimer le modèle « ${existing.nom} » pour toute l’équipe ?`)) {
                commit(deleteModele(existing));
                onDone();
              }
            }}
          >
            Supprimer
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" variant="primary" disabled={!nom.trim()}>
          Enregistrer
        </Button>
      </div>
    </form>
  );
}
