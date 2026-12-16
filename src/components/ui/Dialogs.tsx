import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  Check,
  ClipboardList,
  Download,
  FileDown,
  FileJson,
  FileUp,
  X,
} from 'lucide-react';
import type { ProjectState } from '../../model/types';
import { buildSpecification, downloadProject, downloadSpecificationCSV, projectFromJSON } from '../../export/specification';
import { useCADStore } from '../../store/useCADStore';

function SpecificationDialog({ project, onClose }: { project: ProjectState; onClose: () => void }) {
  const spec = buildSpecification(project);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="max-h-[90vh] w-full max-w-[920px] overflow-hidden rounded-xl border border-cad-line bg-[#111821] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[.08] px-5 py-4">
          <div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10"><ClipboardList size={18} className="text-amber-300" /></div><div><h2 className="text-[14px] font-semibold text-slate-100">Спецификация и карта раскроя</h2><p className="mt-0.5 text-[10px] text-slate-500">{project.name} · ГОСТ-каталог · все размеры в мм</p></div></div>
          <div className="flex items-center gap-2"><button onClick={() => downloadSpecificationCSV(project)} className="small-button"><FileDown size={13} /> CSV</button><button onClick={onClose} className="rounded p-1.5 text-slate-500 hover:bg-white/5 hover:text-white"><X size={17} /></button></div>
        </div>
        <div className="max-h-[calc(90vh-72px)] overflow-y-auto p-5">
          <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4">
            {[
              ['Масса конструкции', `${spec.totalMassKg.toFixed(2)} кг`, 'text-amber-300'],
              ['Сталь / крепёж', `${spec.steelMassKg.toFixed(2)} кг`, 'text-slate-100'],
              ['Древесина ламелей', `${spec.woodMassKg.toFixed(2)} кг`, 'text-orange-200'],
              ['Количество деталей', `${spec.partCount} шт.`, 'text-sky-200'],
            ].map(([label, value, color]) => <div key={label} className="rounded-lg border border-white/[.07] bg-[#151e28] p-3"><div className="text-[9px] uppercase tracking-wider text-slate-600">{label}</div><div className={`mt-1 font-mono text-[18px] font-semibold ${color}`}>{value}</div></div>)}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.1fr_.9fr]">
            <section className="overflow-hidden rounded-lg border border-white/[.07]">
              <div className="border-b border-white/[.06] bg-[#151e28] px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Ведомость деталей</div>
              <div className="max-h-[360px] overflow-auto">
                <table className="w-full border-collapse text-left text-[10px]">
                  <thead className="sticky top-0 bg-[#10161e] text-[8px] uppercase text-slate-600"><tr><th className="px-3 py-2 font-medium">Наименование / стандарт</th><th className="px-2 py-2 text-right font-medium">Кол.</th><th className="px-3 py-2 text-right font-medium">Масса</th></tr></thead>
                  <tbody>{spec.counts.map((item, i) => <tr key={`${item.name}-${i}`} className="border-t border-white/[.04] hover:bg-white/[.02]"><td className="px-3 py-2"><div className="font-medium text-slate-300">{item.name}</div><div className="mt-0.5 text-[8px] text-slate-600">{item.standard}</div></td><td className="px-2 py-2 text-right font-mono text-slate-400">{item.count}</td><td className="px-3 py-2 text-right font-mono text-slate-300">{item.massKg.toFixed(3)} кг</td></tr>)}</tbody>
                </table>
              </div>
            </section>

            <section className="overflow-hidden rounded-lg border border-white/[.07]">
              <div className="border-b border-white/[.06] bg-[#151e28] px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Карта раскроя · хлысты</div>
              <div className="max-h-[360px] overflow-auto p-2">
                {spec.cutPlan.length === 0 && <p className="p-3 text-[10px] text-slate-600">Нет профилей для линейного раскроя.</p>}
                {spec.cutPlan.map((group) => <div key={group.profileId} className="mb-3 rounded-md border border-white/[.05] bg-[#10161e] p-2.5">
                  <div className="mb-2 flex items-start justify-between gap-2"><span className="text-[10px] font-medium text-slate-300">{group.profileName}</span><span className="shrink-0 rounded bg-sky-500/10 px-1.5 py-0.5 font-mono text-[8px] text-sky-300">{group.bars.length} × {group.stockLength} мм</span></div>
                  <div className="space-y-1.5">
                    {group.bars.map((bar) => <div key={bar.index}>
                      <div className="mb-0.5 flex justify-between text-[8px] text-slate-600"><span>Хлыст {bar.index}</span><span>{bar.used.toFixed(0)} / {bar.stockLength} мм · отход {bar.waste.toFixed(0)} мм</span></div>
                      <div className="flex h-3 overflow-hidden rounded-sm bg-[#253142]" title={`${bar.cuts.length} резов`}>
                        {bar.cuts.map((cut) => <div key={cut.partId} style={{ width: `${Math.min(100, cut.length / bar.stockLength * 100)}%` }} className="mr-[1px] h-full bg-gradient-to-r from-amber-600 to-amber-400" title={`${cut.name}: ${cut.length} мм`} />)}
                        <div className="h-full flex-1 bg-slate-800/70" />
                      </div>
                    </div>)}
                  </div>
                  <div className="mt-2 flex justify-between text-[8px] text-slate-600"><span>Использование: {(group.efficiency * 100).toFixed(1)}%</span><span>Отходы: {group.totalWaste.toFixed(0)} мм</span></div>
                </div>)}
                <div className="mt-2 rounded border border-white/[.05] bg-[#10161e] p-2 text-[8px] leading-4 text-slate-600">Раскрой: First-Fit Decreasing, сортировка по длине; припуск на пропил 3 мм. Профильные листы отображаются в ведомости, но не в раскрое хлыстов.</div>
              </div>
            </section>
          </div>
          {!!spec.warnings.length && <div className="mt-4 rounded-lg border border-amber-500/15 bg-amber-500/[.04] p-3"><div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold text-amber-300"><AlertTriangle size={13} /> Примечания к расчёту</div><ul className="space-y-1">{spec.warnings.map((warning, i) => <li key={i} className="text-[9px] leading-4 text-amber-100/60">• {warning}</li>)}</ul></div>}
        </div>
      </div>
    </div>
  );
}

function ProjectDialog({ project, onClose }: { project: ProjectState; onClose: () => void }) {
  const replaceProject = useCADStore((s) => s.replaceProject);
  const addToast = useCADStore((s) => s.addToast);
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const importJSON = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    try {
      const parsed = projectFromJSON(await file.text());
      replaceProject(parsed);
      addToast(`Импортирован проект «${parsed.name}»`, 'success');
      onClose();
    } catch (error) {
      addToast(error instanceof Error ? error.message : 'Не удалось прочитать JSON проекта', 'error');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="w-full max-w-[490px] overflow-hidden rounded-xl border border-cad-line bg-[#111821] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[.08] px-5 py-4"><div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/10"><FileJson size={17} className="text-sky-300" /></div><div><h2 className="text-[14px] font-semibold text-slate-100">Проект JSON</h2><p className="mt-0.5 text-[10px] text-slate-500">Сохранение, экспорт и загрузка схемы</p></div></div><button onClick={onClose} className="rounded p-1.5 text-slate-500 hover:bg-white/5 hover:text-white"><X size={17} /></button></div>
        <div className="space-y-2 p-5">
          <button onClick={() => { downloadProject(project); addToast('JSON проекта экспортирован', 'success'); }} className="flex w-full items-center gap-3 rounded-lg border border-white/[.07] bg-[#151e28] p-3 text-left transition hover:border-sky-500/25 hover:bg-[#192431]"><div className="flex h-8 w-8 items-center justify-center rounded bg-sky-500/10"><Download size={15} className="text-sky-300" /></div><span className="flex-1"><span className="block text-[11px] font-medium text-slate-200">Экспортировать JSON</span><span className="mt-0.5 block text-[9px] text-slate-600">{project.name} · {project.parts.length} деталей · мм/кг</span></span><ArrowDownToLine size={14} className="text-slate-600" /></button>
          <button disabled={busy} onClick={() => fileRef.current?.click()} className="flex w-full items-center gap-3 rounded-lg border border-white/[.07] bg-[#151e28] p-3 text-left transition hover:border-amber-500/25 hover:bg-[#192431]"><div className="flex h-8 w-8 items-center justify-center rounded bg-amber-500/10"><FileUp size={15} className="text-amber-300" /></div><span className="flex-1"><span className="block text-[11px] font-medium text-slate-200">Импортировать проект</span><span className="mt-0.5 block text-[9px] text-slate-600">Загрузить файл .json, проект будет заменён</span></span><ArrowDownToLine size={14} className="rotate-180 text-slate-600" /></button>
          <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => importJSON(e.target.files?.[0])} />
          <div className="mt-3 flex items-start gap-2 rounded border border-amber-500/10 bg-amber-500/[.04] p-2.5 text-[9px] leading-4 text-amber-100/50"><AlertTriangle size={12} className="mt-0.5 shrink-0 text-amber-400/70" />Импорт заменит текущую модель. Локальная автосохранённая копия будет перезаписана.</div>
        </div>
        <div className="flex items-center justify-between border-t border-white/[.06] px-5 py-3 text-[9px] text-slate-600"><span>Автосохранение в браузере включено</span><span className="flex items-center gap-1 text-emerald-400/80"><Check size={11} /> готово</span></div>
      </div>
    </div>
  );
}

export function Dialogs() {
  const modal = useCADStore((s) => s.activeModal);
  const close = useCADStore((s) => s.openModal);
  const project = useCADStore((s) => s.project);
  if (modal === 'specification') return <SpecificationDialog project={project} onClose={() => close(null)} />;
  if (modal === 'project') return <ProjectDialog project={project} onClose={() => close(null)} />;
  if (modal === 'shortcuts') return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) close(null); }}>
      <div className="w-full max-w-md rounded-xl border border-cad-line bg-[#111821] p-5">
        <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold">Сочетания клавиш</h2><button onClick={() => close(null)}><X size={16} /></button></div>
        <div className="space-y-2 text-[10px]">{[['V', 'Выбор'], ['G', 'Перемещение'], ['D', 'Сверление'], ['W', 'Сварной узел'], ['H', 'Шарнир'], ['Space', 'Play / Pause'], ['Delete', 'Удалить выбранное'], ['Ctrl + D', 'Дублировать']].map(([k, label]) => <div key={k} className="flex justify-between border-b border-white/[.05] py-1.5"><span className="text-slate-400">{label}</span><kbd className="rounded bg-[#202a36] px-2 py-0.5 font-mono text-slate-300">{k}</kbd></div>)}</div>
      </div>
    </div>
  );
  return null;
}

export function Toast() {
  const toast = useCADStore((s) => s.toast);
  if (!toast) return null;
  const color = toast.kind === 'success' ? 'border-emerald-500/25 text-emerald-200' : toast.kind === 'warning' ? 'border-amber-500/25 text-amber-200' : toast.kind === 'error' ? 'border-red-500/25 text-red-200' : 'border-sky-500/25 text-sky-200';
  return <div className={`fixed bottom-8 left-1/2 z-[70] -translate-x-1/2 rounded-lg border bg-[#101820]/95 px-3 py-2 text-[10px] shadow-2xl backdrop-blur ${color}`}>{toast.message}</div>;
}
