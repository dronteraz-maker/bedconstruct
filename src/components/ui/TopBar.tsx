import { useState } from 'react';
import {
  BadgeCheck,
  ChevronDown,
  CircleHelp,
  ClipboardList,
  Cloud,
  FileJson,
  HardDriveDownload,
  Save,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import { useCADStore } from '../../store/useCADStore';

export function TopBar() {
  const project = useCADStore((s) => s.project);
  const setName = useCADStore((s) => s.setProjectName);
  const openModal = useCADStore((s) => s.openModal);
  const save = useCADStore((s) => s.saveProject);
  const savedAt = useCADStore((s) => s.savedAt);
  const notify = useCADStore((s) => s.addToast);
  const [editing, setEditing] = useState(false);
  const [nameDraft, setNameDraft] = useState(project.name);
  const startEdit = () => { setNameDraft(project.name); setEditing(true); };
  const commitEdit = () => { setName(nameDraft.trim() || 'Новый проект'); setEditing(false); };

  return (
    <header className="z-20 flex h-[54px] shrink-0 items-center justify-between border-b border-cad-line bg-[#10151d] px-3 shadow-[0_2px_12px_rgba(0,0,0,.18)]">
      <div className="flex min-w-0 items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-amber-500/20 bg-amber-500/[.08]">
          <svg width="21" height="21" viewBox="0 0 32 32" fill="none" aria-label="BedConstruct"><path d="M5 22V13l11-6 11 6v9" stroke="#F4B740" strokeWidth="2.2" strokeLinejoin="round"/><path d="M5 22h22M9 22v-5h14v5" stroke="#5EBDE8" strokeWidth="1.8"/><circle cx="8" cy="24" r="1.5" fill="#93A4B8"/><circle cx="24" cy="24" r="1.5" fill="#93A4B8"/></svg>
        </div>
        <div className="hidden min-w-0 sm:block">
          <div className="flex items-center gap-1.5"><span className="text-[12px] font-bold tracking-tight text-slate-100">BED<span className="text-amber-400">CONSTRUCT</span></span><span className="rounded bg-[#222d39] px-1 py-0.5 font-mono text-[8px] text-slate-500">BETA</span></div>
          {editing ? <input autoFocus value={nameDraft} onChange={(e) => setNameDraft(e.target.value)} onBlur={commitEdit} onKeyDown={(e) => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') setEditing(false); }} className="mt-0.5 w-[280px] bg-transparent text-[9px] text-slate-400 outline-none" /> : <button onClick={startEdit} title="Переименовать проект" className="mt-0.5 max-w-[290px] truncate text-left text-[9px] text-slate-500 hover:text-slate-300">{project.name}</button>}
        </div>
        <span className="mx-1 hidden h-7 w-px bg-white/[.08] lg:block" />
        <div className="hidden items-center gap-1.5 lg:flex">
          <span className="flex items-center gap-1 rounded border border-emerald-500/10 bg-emerald-500/[.04] px-2 py-1 text-[9px] text-emerald-300/80"><ShieldCheck size={11} /> ГОСТ-каталог</span>
          <span className="flex items-center gap-1 rounded border border-sky-500/10 bg-sky-500/[.04] px-2 py-1 text-[9px] text-sky-300/80"><BadgeCheck size={11} /> кинематика OBB</span>
        </div>
      </div>

      <div className="flex items-center gap-1.5">
        <span className="hidden items-center gap-1.5 pr-2 text-[9px] text-slate-600 md:flex"><Cloud size={12} className="text-emerald-400/70" /> {savedAt ? 'Сохранено' : 'Автосохранение'}</span>
        <button onClick={() => openModal('shortcuts')} title="Сочетания клавиш" className="small-button !h-8 !border-transparent !bg-transparent !px-2 text-slate-500 hover:!bg-white/5 hover:!text-slate-200"><CircleHelp size={14} /><span className="hidden xl:inline">Справка</span></button>
        <button onClick={() => openModal('project')} className="small-button !h-8 !px-2.5"><FileJson size={13} /><span className="hidden sm:inline">JSON</span><ChevronDown size={11} className="text-slate-600" /></button>
        <button onClick={() => openModal('specification')} className="flex h-8 items-center gap-1.5 rounded bg-amber-500 px-2.5 text-[10px] font-semibold text-[#18130b] transition hover:bg-amber-400 active:scale-[.98]"><ClipboardList size={13} /><span className="hidden sm:inline">Спецификация</span><span className="sm:hidden">Спец.</span></button>
        <button onClick={save} className="flex h-8 items-center gap-1.5 rounded border border-cad-line bg-cad-850 px-2.5 text-[10px] font-medium text-slate-300 transition hover:border-slate-500 hover:bg-cad-800"><Save size={13} /><span className="hidden md:inline">Сохранить</span></button>
        <button onClick={() => notify('BedConstruct · 3D CAD, ГОСТ, кинематика и проверка коллизий', 'info')} title="О приложении" className="ml-0.5 hidden rounded p-1.5 text-slate-600 hover:bg-white/5 hover:text-slate-200 md:block"><Settings2 size={14} /></button>
      </div>
    </header>
  );
}

export function StatusBar() {
  const project = useCADStore((s) => s.project);
  const selectedIds = useCADStore((s) => s.selectedIds);
  const progress = useCADStore((s) => s.progress);
  const collision = useCADStore((s) => s.simulationCollision);
  const parts = project.parts;
  const totalMass = parts.reduce((s, p) => s + p.massKg, 0);
  const profiles = parts.filter((p) => p.type === 'profile' || p.type === 'sheetPlate').length;
  const slats = parts.filter((p) => p.type === 'slat').length;
  const fasteners = parts.filter((p) => ['bolt', 'nut', 'lockNut', 'washer', 'springWasher'].includes(p.type)).length;
  return (
    <footer className="flex h-[25px] shrink-0 items-center justify-between border-t border-cad-line bg-[#10151d] px-3 text-[9px] text-slate-600">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex items-center gap-1.5"><span className={`h-1.5 w-1.5 rounded-full ${collision ? 'bg-red-400 shadow-[0_0_6px_rgba(248,113,113,.6)]' : 'bg-emerald-400'}`} />{collision ? `Коллизия ${collision.penetrationMm.toFixed(1)} мм` : 'Проверка активна'}</span>
        <span className="hidden md:inline">{profiles} профилей</span><span className="hidden lg:inline">{slats} ламелей</span><span className="hidden xl:inline">{fasteners} крепежа</span>
        <span className="truncate">· {project.name}</span>
      </div>
      <div className="flex shrink-0 items-center gap-3 font-mono"><span>{selectedIds.length ? `${selectedIds.length} выбрано` : 'Нет выделения'}</span><span>{totalMass.toFixed(2)} кг</span><span className="text-amber-400/80">{progress.toFixed(0)}%</span><HardDriveDownload size={12} className="text-slate-700" /></div>
    </footer>
  );
}
