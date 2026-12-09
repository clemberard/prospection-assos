import { useMemo, useState } from 'react';
import { ETAPES, ETAPE_LABEL, MOTIFS_PERTE, type Etape } from '../data/schema';
import { changeEtape } from '../domain/actions';
import { useCrm } from '../store/CrmContext';
import { Button, ETAPE_STYLE, Field, Modal, PageHeader, cx } from '../components/ui';
import { AssoCard } from '../components/items';

export function PipelinePage() {
  const { data, idx, me, commit } = useCrm();
  const [resp, setResp] = useState<string>('');
  const [showClosed, setShowClosed] = useState(false);
  const [mobileEtape, setMobileEtape] = useState<Etape>('contacte');
  const [dragId, setDragId] = useState<string>();
  const [over, setOver] = useState<Etape>();
  const [perdu, setPerdu] = useState<string>();
  const [motif, setMotif] = useState<string>(MOTIFS_PERTE[0]);

  const etapes = showClosed ? ETAPES : ETAPES.filter((e) => e !== 'perdu');

  const columns = useMemo(() => {
    const map = new Map<Etape, typeof data.associations>(ETAPES.map((e) => [e, []]));
    for (const a of data.associations) {
      if (resp && (resp === 'aucun' ? a.responsableId : a.responsableId !== resp)) continue;
      map.get(a.etape)!.push(a);
    }
    // Dans une colonne : la relance la plus proche d'abord, puis la plus récemment modifiée.
    const far = '9999';
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          (idx.tachesOuvertes.get(a.id)?.[0]?.echeance ?? far).localeCompare(idx.tachesOuvertes.get(b.id)?.[0]?.echeance ?? far) ||
          b.updatedAt.localeCompare(a.updatedAt),
      );
    }
    return map;
  }, [data.associations, idx, resp]);

  function move(id: string, etape: Etape) {
    const asso = data.associations.find((a) => a.id === id);
    if (!asso || asso.etape === etape) return;
    if (etape === 'perdu') return setPerdu(id);
    commit(changeEtape(asso, etape, me?.id));
  }

  const filters = (
    <div className="flex flex-wrap items-center gap-2">
      <select className="field w-auto" value={resp} onChange={(e) => setResp(e.target.value)} aria-label="Responsable">
        <option value="">Toute l’équipe</option>
        {data.team.map((m) => (
          <option key={m.id} value={m.id}>
            {m.id === me?.id ? `Moi (${m.nom})` : m.nom}
          </option>
        ))}
        <option value="aucun">Sans responsable</option>
      </select>
      <label className="hidden items-center gap-2 text-sm text-slate-600 lg:flex">
        <input type="checkbox" className="accent-brand-600" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} />
        Afficher « Perdu »
      </label>
    </div>
  );

  return (
    <>
      <PageHeader title="Pipeline" subtitle="Glisse une carte pour changer son étape." actions={filters} />

      {/* Téléphone : une étape à la fois */}
      <div className="lg:hidden">
        <div className="-mx-4 mb-3 flex gap-1.5 overflow-x-auto px-4 pb-1">
          {ETAPES.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => setMobileEtape(e)}
              className={cx(
                'inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium ring-1',
                mobileEtape === e ? 'bg-slate-900 text-white ring-slate-900' : 'bg-white text-slate-700 ring-slate-300',
              )}
            >
              <span className={cx('size-2 rounded-full', ETAPE_STYLE[e].dot)} />
              {ETAPE_LABEL[e]}
              <span className={mobileEtape === e ? 'text-white/70' : 'text-slate-400'}>{columns.get(e)!.length}</span>
            </button>
          ))}
        </div>
        <div className="grid gap-2">
          {columns.get(mobileEtape)!.map((a) => (
            <div key={a.id}>
              <AssoCard asso={a} showEtape={false} />
            </div>
          ))}
          {!columns.get(mobileEtape)!.length && <p className="py-8 text-center text-sm text-slate-500">Aucune association à cette étape.</p>}
        </div>
      </div>

      {/* Ordinateur : colonnes + glisser-déposer */}
      <div className="-mx-10 hidden overflow-x-auto px-10 pb-4 lg:block">
        <div className="flex gap-3" style={{ minWidth: etapes.length * 200 }}>
          {etapes.map((e) => {
            const list = columns.get(e)!;
            return (
              <div
                key={e}
                onDragOver={(ev) => {
                  if (!dragId) return;
                  ev.preventDefault();
                  setOver(e);
                }}
                onDragLeave={() => setOver((o) => (o === e ? undefined : o))}
                onDrop={(ev) => {
                  ev.preventDefault();
                  if (dragId) move(dragId, e);
                  setDragId(undefined);
                  setOver(undefined);
                }}
                className={cx('flex min-h-64 w-48 flex-1 flex-col rounded-xl bg-slate-100/80 p-2 ring-1 ring-transparent transition', over === e && 'bg-brand-50 ring-brand-500')}
              >
                <div className="mb-2 flex items-center gap-2 px-1.5 pt-1">
                  <span className={cx('size-2.5 rounded-full', ETAPE_STYLE[e].dot)} />
                  <span className="text-sm font-semibold text-slate-700">{ETAPE_LABEL[e]}</span>
                  <span className="ml-auto text-sm text-slate-400 tabular-nums">{list.length}</span>
                </div>
                <div className="flex flex-col gap-2">
                  {list.map((a) => (
                    <div
                      key={a.id}
                      draggable
                      onDragStart={(ev) => {
                        setDragId(a.id);
                        ev.dataTransfer.effectAllowed = 'move';
                        ev.dataTransfer.setData('text/plain', a.id);
                      }}
                      onDragEnd={() => {
                        setDragId(undefined);
                        setOver(undefined);
                      }}
                      className={cx('cursor-grab active:cursor-grabbing', dragId === a.id && 'opacity-40')}
                    >
                      <AssoCard asso={a} showEtape={false} compact />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <Modal
        open={!!perdu}
        onClose={() => setPerdu(undefined)}
        title="Passer en « Perdu »"
        footer={
          <>
            <Button onClick={() => setPerdu(undefined)}>Annuler</Button>
            <Button
              variant="primary"
              onClick={() => {
                const asso = data.associations.find((a) => a.id === perdu);
                if (asso) commit(changeEtape(asso, 'perdu', me?.id, motif));
                setPerdu(undefined);
              }}
            >
              Confirmer
            </Button>
          </>
        }
      >
        <Field label="Pourquoi ?">
          <select className="field" value={motif} onChange={(e) => setMotif(e.target.value)}>
            {MOTIFS_PERTE.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </Field>
      </Modal>
    </>
  );
}
