import { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  CirclePause,
  CirclePlay,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  LockKeyhole,
  Move3d,
  Rotate3d,
  Ruler,
  Settings2,
  Trash2,
  Undo2,
  WandSparkles,
} from 'lucide-react';
import { DRILL_DIAMETERS, findProfile, STEEL_DENSITY_KG_M3 } from '../../data/gostCatalog';
import type { Part } from '../../model/types';
import { solvePose } from '../../kinematics/pose';
import { resolvePartTransform } from '../../kinematics/resolvePart';
import { useCADStore } from '../../store/useCADStore';

function Field({ label, value, onChange, suffix = 'мм', step = 1, disabled = false }: { label: string; value: number; onChange: (n: number) => void; suffix?: string; step?: number; disabled?: boolean }) {
  return (
    <label className="block">
      <span className="field-label">{label}</span>
      <span className="relative block">
        <input type="number" step={step} disabled={disabled} value={Number.isFinite(value) ? Number(value.toFixed(2)) : 0} onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) onChange(n); }} className="field-input pr-8 disabled:cursor-not-allowed disabled:opacity-50" />
        <span className="pointer-events-none absolute right-2 top-[8px] text-[9px] text-slate-600">{suffix}</span>
      </span>
    </label>
  );
}

function PartProperties({ part, progress, kinematic }: { part: Part; progress: number; kinematic: ReturnType<typeof useCADStore.getState>['project']['kinematic'] }) {
  const update = useCADStore((s) => s.updatePart);
  const updatePos = useCADStore((s) => s.updatePartPosition);
  const deleteSelected = useCADStore((s) => s.deleteSelected);
  const addToast = useCADStore((s) => s.addToast);
  const profile = part.profileId ? findProfile(part.profileId) : undefined;
  const isMotion = part.kinematic !== 'none' && part.kinematic !== undefined;
  const transform = resolvePartTransform(part, progress / 100, kinematic);
  const rotation = transform.rotation;
  const position = transform.position;

  return (
    <section className="border-b border-white/[.07] px-3 py-3">
      <div className="mb-2 flex items-center justify-between">
        <div className="section-title"><Settings2 size={13} className="text-cad-info" /> Свойства детали</div>
        <button onClick={deleteSelected} title="Удалить выбранные детали" className="rounded p-1 text-slate-600 transition hover:bg-red-500/10 hover:text-red-300"><Trash2 size={13} /></button>
      </div>
      <input value={part.name} onChange={(e) => update(part.id, { name: e.target.value })} className="mb-2 h-8 w-full rounded border border-cad-line bg-[#0c1118] px-2 text-[10px] text-slate-200 outline-none focus:border-cad-accent/60" />
      <div className="mb-2 flex items-center gap-1.5">
        <span className="rounded bg-[#1c2734] px-1.5 py-1 text-[9px] uppercase text-slate-400">{part.type}</span>
        {part.kind && <span className="rounded bg-[#1c2734] px-1.5 py-1 font-mono text-[9px] text-slate-400">{part.kind}</span>}
        {part.groupId && <span className="truncate text-[9px] text-slate-600">· {part.groupId}</span>}
      </div>
      {profile && <div className="mb-2 rounded border border-white/[.06] bg-[#111821] p-2 text-[9px] text-slate-500">
        <div className="flex justify-between"><span>{profile.gost}</span><span>{profile.kgPerM.toFixed(3)} кг/м</span></div>
        <div className="mt-1 flex justify-between"><span>Сечение / плотность стали</span><span>{profile.areaMm2.toFixed(0)} мм² · {STEEL_DENSITY_KG_M3}</span></div>
      </div>}
      <div className="grid grid-cols-3 gap-1.5">
        <Field label="X" value={position[0]} disabled={isMotion} onChange={(v) => updatePos(part.id, [v, part.position[1], part.position[2]])} />
        <Field label="Y" value={position[1]} disabled={isMotion} onChange={(v) => updatePos(part.id, [part.position[0], v, part.position[2]])} />
        <Field label="Z" value={position[2]} disabled={isMotion} onChange={(v) => updatePos(part.id, [part.position[0], part.position[1], v])} />
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1.5">
        <Field label="Поворот X" value={rotation[0]} suffix="°" step={1} disabled={isMotion} onChange={(v) => update(part.id, { rotation: [v, rotation[1], rotation[2]] })} />
        <Field label="Поворот Y" value={rotation[1]} suffix="°" step={1} disabled={isMotion} onChange={(v) => update(part.id, { rotation: [rotation[0], v, rotation[2]] })} />
        <Field label="Поворот Z" value={rotation[2]} suffix="°" step={1} disabled={isMotion} onChange={(v) => update(part.id, { rotation: [rotation[0], rotation[1], v] })} />
      </div>
      {part.type === 'profile' && <div className="mt-2 grid grid-cols-2 gap-1.5">
        <Field label="Длина реза" value={part.length} onChange={(v) => update(part.id, { length: Math.max(1, Math.round(v)), name: `${part.name.replace(/ · рез .*$/, '')} · рез ${Math.max(1, Math.round(v))} мм` })} />
        <label><span className="field-label">Запил торцов</span><select value={part.cutAngle ?? 90} onChange={(e) => update(part.id, { cutAngle: Number(e.target.value) as 90 | 45 })} className="field-select"><option value={90}>90° / 90°</option><option value={45}>45° / 45°</option></select></label>
      </div>}
      <div className="mt-2 flex items-center justify-between rounded bg-[#111821] px-2 py-1.5 text-[9px]">
        <span className="text-slate-500">Расчётная масса</span><span className="font-mono text-slate-200">{part.massKg.toFixed(3)} кг</span>
      </div>
      {isMotion && <div className="mt-2 flex items-start gap-1.5 rounded border border-sky-500/10 bg-sky-500/[.035] p-2 text-[9px] leading-4 text-slate-500"><LockKeyhole size={11} className="mt-0.5 shrink-0 text-sky-400" /> Положение управляется кинематическим решателем. Для изменений размера рамы обновите параметры проекта.</div>}
      {!!part.holes.length && <div className="mt-2">
        <div className="mb-1 flex items-center justify-between text-[9px] font-semibold uppercase tracking-wider text-slate-500"><span>Отверстия / центры</span><span>{part.holes.length}</span></div>
        <div className="max-h-24 space-y-1 overflow-y-auto">
          {part.holes.map((hole) => <div key={hole.id} className="flex items-center justify-between rounded bg-[#10161e] px-2 py-1 text-[9px] text-slate-500"><span>Ø{hole.diameter} · ({hole.p.map((n) => Math.round(n)).join(', ')})</span><button onClick={() => update(part.id, { holes: part.holes.filter((h) => h.id !== hole.id) })} className="text-slate-700 hover:text-red-300"><Trash2 size={10} /></button></div>)}
        </div>
      </div>}
      <button onClick={() => addToast(`Деталь ${part.id} · ${part.name}`, 'info')} className="mt-2 flex w-full items-center justify-center gap-1 text-[9px] text-slate-600 hover:text-slate-300"><CircleHelp size={11} /> Информация о детали</button>
    </section>
  );
}

function EmptyProperties() {
  return <div className="flex flex-col items-center px-6 py-7 text-center">
    <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-full border border-white/[.08] bg-[#151d27]"><Move3d size={15} className="text-slate-500" /></div>
    <div className="text-[10px] font-medium text-slate-400">Деталь не выбрана</div>
    <div className="mt-1 text-[9px] leading-4 text-slate-600">Выберите элемент в 3D-сцене, чтобы посмотреть координаты, размеры и отверстия.</div>
  </div>;
}

export function InspectorPanel() {
  const project = useCADStore((s) => s.project);
  const selectedIds = useCADStore((s) => s.selectedIds);
  const parts = project.parts;
  const selectedParts = useMemo(() => parts.filter((p) => selectedIds.includes(p.id)), [parts, selectedIds]);
  const progress = useCADStore((s) => s.progress);
  const setProgress = useCADStore((s) => s.setProgress);
  const playing = useCADStore((s) => s.playing);
  const setPlaying = useCADStore((s) => s.setPlaying);
  const xray = useCADStore((s) => s.xray);
  const setXray = useCADStore((s) => s.setXray);
  const k = project.kinematic;
  const updateK = useCADStore((s) => s.updateKinematic);
  const addToast = useCADStore((s) => s.addToast);
  const weldSelected = useCADStore((s) => s.weldSelected);
  const setDrillDiameter = useCADStore((s) => s.setDrillDiameter);
  const setDrillCoords = useCADStore((s) => s.setDrillCoords);
  const setTool = useCADStore((s) => s.setTool);
  const drillDiameter = useCADStore((s) => s.drillDiameter);
  const drillX = useCADStore((s) => s.drillX);
  const drillY = useCADStore((s) => s.drillY);
  const snapMode = useCADStore((s) => s.snapMode);
  const tool = useCADStore((s) => s.tool);
  const collision = useCADStore((s) => s.simulationCollision);
  const pose = useMemo(() => solvePose(progress / 100, k), [progress, k]);
  const totalMass = useMemo(() => parts.reduce((sum, p) => sum + p.massKg, 0), [parts]);
  const steelCount = parts.filter((p) => p.type === 'profile' || p.type === 'sheetPlate').length;
  const mattressCount = parts.filter((p) => p.type === 'mattress').length;

  const play = () => {
    if (!k.enabled) {
      addToast('Кинематический решатель выключен в настройках.', 'warning');
      return;
    }
    if (progress >= 100) setProgress(0);
    setPlaying(!playing);
  };

  return (
    <aside className="right-panel panel flex h-full w-[326px] shrink-0 flex-col border-l border-cad-line border-r-0">
      <div className="flex h-[44px] items-center justify-between border-b border-white/[.06] px-3">
        <div className="section-title"><Settings2 size={13} className="text-cad-info" /> Инспектор</div>
        <span className="font-mono text-[9px] text-slate-600">{selectedParts.length ? `${selectedParts.length} выбрано` : `${parts.length} деталей`}</span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {selectedParts.length === 1 ? <PartProperties part={selectedParts[0]} progress={progress} kinematic={k} /> : selectedParts.length > 1 ? (
          <div className="border-b border-white/[.07] px-3 py-3"><div className="section-title">Групповое выделение</div><p className="mt-2 text-[10px] text-slate-500">Выбрано {selectedParts.length} деталей · суммарная масса {selectedParts.reduce((s, p) => s + p.massKg, 0).toFixed(2)} кг</p><p className="mt-1 text-[9px] text-slate-600">Используйте инструмент «Сварной узел», чтобы объединить их в жёсткое тело.</p><button onClick={weldSelected} className="small-button mt-2 w-full"><WandSparkles size={12} /> Создать сварной узел</button></div>
        ) : <EmptyProperties />}

        {tool === 'drill' && <section className="border-b border-white/[.07] bg-sky-500/[.025] px-3 py-3">
          <div className="mb-2 flex items-center justify-between"><div className="section-title"><Ruler size={13} className="text-sky-300" /> Параметры сверления</div><button onClick={() => setTool('select')} className="text-[9px] text-slate-500 hover:text-white">Готово</button></div>
          <p className="mb-2 text-[9px] leading-4 text-slate-500">Задайте локальные координаты центра, затем щёлкните грань детали в 3D-сцене.</p>
          <label className="block"><span className="field-label">Диаметр отверстия</span><select value={drillDiameter} onChange={(e) => setDrillDiameter(Number(e.target.value))} className="field-select">{DRILL_DIAMETERS.map((diameter) => <option key={diameter} value={diameter}>Ø{diameter} мм</option>)}</select></label>
          <div className="mt-2 grid grid-cols-2 gap-2"><Field label="Координата 1" value={drillX} onChange={(value) => setDrillCoords(value, drillY)} /><Field label="Координата 2" value={drillY} onChange={(value) => setDrillCoords(drillX, value)} /></div>
          <p className="mt-2 text-[8px] text-slate-600">Привязка: {snapMode} · после щелчка отверстие создаётся сквозным.</p>
        </section>}

        <section className="border-b border-white/[.07] px-3 py-3">
          <div className="mb-2 flex items-center justify-between">
            <div className="section-title"><ArrowLeftRight size={13} className="text-amber-300" /> Симулятор механизма</div>
            <button onClick={() => updateK({ enabled: !k.enabled })} className={`relative h-[18px] w-8 rounded-full transition ${k.enabled ? 'bg-emerald-500/40' : 'bg-slate-700'}`} aria-label="Включить кинематику"><span className={`absolute top-[3px] h-3 w-3 rounded-full transition ${k.enabled ? 'left-[17px] bg-emerald-300' : 'left-[3px] bg-slate-400'}`} /></button>
          </div>
          <div className="mb-2 flex items-center justify-between text-[9px] text-slate-500"><span>0% · Сложено / День</span><span>100% · Разложено / Ночь</span></div>
          <div className="flex items-center gap-2">
            <input type="range" min={0} max={100} step={0.1} value={progress} onChange={(e) => { setProgress(Number(e.target.value)); if (playing) setPlaying(false); }} disabled={!k.enabled} className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-[#293544] disabled:cursor-not-allowed" />
            <span className="w-10 text-right font-mono text-[11px] font-semibold text-amber-300">{progress.toFixed(0)}%</span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            <button onClick={play} className={`flex h-8 items-center justify-center gap-1 rounded text-[10px] font-semibold transition ${playing ? 'bg-amber-500 text-[#1c150a]' : 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'}`}>
              {playing ? <CirclePause size={13} /> : <CirclePlay size={13} />}{playing ? 'Пауза' : 'Play'}
            </button>
            <button onClick={() => { setPlaying(false); setProgress(0); }} className="small-button !px-1.5"><Undo2 size={12} /> Сложить</button>
            <button onClick={() => { setPlaying(false); setProgress(100); }} className="small-button !px-1.5"><ArrowDownToLine size={12} className="rotate-180" /> Разложить</button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1 rounded bg-[#0f151d] px-2 py-2 text-center">
            <div><div className="font-mono text-[10px] text-slate-200">{pose.thetaDeg.toFixed(1)}°</div><div className="text-[8px] text-slate-600">угол спинки</div></div>
            <div><div className="font-mono text-[10px] text-slate-200">{pose.seatCenterZ.toFixed(0)}</div><div className="text-[8px] text-slate-600">Z сиденья, мм</div></div>
            <div><div className={`font-mono text-[10px] ${pose.feasible ? 'text-emerald-300' : 'text-red-300'}`}>{pose.feasible ? 'OK' : 'ERR'}</div><div className="text-[8px] text-slate-600">связь тяги</div></div>
          </div>
          {collision ? <div className="mt-2 rounded border border-red-500/25 bg-red-500/[.08] p-2 text-[9px] leading-4 text-red-200"><div className="flex items-center gap-1 font-semibold"><AlertTriangle size={11} /> Столкновение · {collision.penetrationMm.toFixed(1)} мм</div><div className="mt-0.5 text-red-200/70">{collision.message}</div></div> : <div className="mt-2 flex items-center gap-1.5 rounded border border-emerald-500/10 bg-emerald-500/[.03] px-2 py-1.5 text-[9px] text-emerald-300/70"><CheckCircle2 size={11} /> Столкновений не обнаружено</div>}
        </section>

        <section className="border-b border-white/[.07] px-3 py-3">
          <div className="mb-2 flex items-center justify-between"><div className="section-title"><Crosshair size={13} className="text-sky-300" /> Кинематика / связь</div><span className="rounded bg-sky-500/10 px-1.5 py-0.5 text-[8px] text-sky-300">{k.scheme === 'z-offset-hinge' ? 'Z-OFFSET' : 'РУЧНАЯ'}</span></div>
          <div className="space-y-1 text-[9px]">
            <div className="inspector-row"><span className="muted">Ось направляющей Z</span><span className="font-mono text-slate-300">{k.zg.toFixed(1)} мм</span></div>
            <div className="inspector-row"><span className="muted">Ось смещённого шарнира</span><span className="font-mono text-slate-300">М10 · 50 мм</span></div>
            <div className="inspector-row"><span className="muted">Смещение оси над рамой</span><span className="font-mono text-slate-300">{k.vH.toFixed(0)} мм</span></div>
            <div className="inspector-row"><span className="muted">Длина тяги (решатель)</span><span className="font-mono text-slate-300">{pose.rodLength.toFixed(1)} мм</span></div>
            <div className="inspector-row"><span className="muted">Невязка связи</span><span className={`font-mono ${Math.abs(pose.rodError) < .1 ? 'text-emerald-300' : 'text-red-300'}`}>{pose.rodError.toFixed(3)} мм</span></div>
          </div>
          <details className="mt-2 rounded border border-white/[.05] bg-[#111821]">
            <summary className="flex cursor-pointer list-none items-center justify-between px-2 py-1.5 text-[9px] text-slate-500"><span>Настройка точек осей</span><ChevronDown size={12} /></summary>
            <div className="grid grid-cols-2 gap-2 border-t border-white/[.05] p-2">
              <Field label="Подъём оси B, vH" value={k.vH} onChange={(v) => updateK({ vH: v })} />
              <Field label="Шарнир по спинке, uH" value={k.uH} onChange={(v) => updateK({ uH: v })} />
              <Field label="Шарнир по сиденью, aH" value={k.aH} onChange={(v) => updateK({ aH: v })} />
              <Field label="Ось направляющей, Z" value={k.zg} onChange={(v) => updateK({ zg: v })} />
              <Field label="Клиренс сложено" value={k.clearanceFold} onChange={(v) => updateK({ clearanceFold: v })} />
              <Field label="Клиренс разложено" value={k.clearanceOpen} onChange={(v) => updateK({ clearanceOpen: v })} />
            </div>
            <p className="px-2 pb-2 text-[8px] leading-3 text-slate-600">Изменение координат немедленно перестраивает замкнутую кинематическую цепь и проверку столкновений.</p>
          </details>
        </section>

        <section className="border-b border-white/[.07] px-3 py-3">
          <div className="mb-2 flex items-center justify-between"><div className="section-title"><Eye size={13} className="text-violet-300" /> Видимость / сцена</div><span className="text-[8px] text-slate-600">МАТРАСЫ</span></div>
          <button onClick={() => setXray(!xray)} className={`flex w-full items-center justify-between rounded border px-2.5 py-2 transition ${xray ? 'border-sky-500/30 bg-sky-500/[.08]' : 'border-white/[.06] bg-[#111821] hover:border-white/[.12]'}`}>
            <span className="flex items-center gap-2 text-[10px] text-slate-300">{xray ? <EyeOff size={13} className="text-sky-300" /> : <Eye size={13} />} X-Ray · полупрозрачность 30%</span>
            <span className={`h-3 w-3 rounded-sm border ${xray ? 'border-sky-300 bg-sky-400' : 'border-slate-600'}`}>{xray && <Check size={10} className="text-slate-950" />}</span>
          </button>
          <div className="mt-2 grid grid-cols-3 gap-1.5 text-center">
            <div className="rounded bg-[#111821] py-1.5"><div className="font-mono text-[10px] text-slate-200">{steelCount}</div><div className="text-[8px] text-slate-600">металлопрофилей</div></div>
            <div className="rounded bg-[#111821] py-1.5"><div className="font-mono text-[10px] text-slate-200">{mattressCount}</div><div className="text-[8px] text-slate-600">матраса</div></div>
            <div className="rounded bg-[#111821] py-1.5"><div className="font-mono text-[10px] text-slate-200">{project.joints.length}</div><div className="text-[8px] text-slate-600">связей</div></div>
          </div>
        </section>

        <section className="px-3 py-3">
          <div className="mb-2 flex items-center justify-between"><div className="section-title"><Ruler size={13} className="text-emerald-300" /> Сводка проекта</div><WandSparkles size={13} className="text-slate-700" /></div>
          <div className="space-y-1 text-[9px]">
            <div className="inspector-row"><span className="muted">Деталей всего</span><span className="font-mono text-slate-300">{parts.length} шт.</span></div>
            <div className="inspector-row"><span className="muted">Расчётная масса стали</span><span className="font-mono text-slate-300">{totalMass.toFixed(2)} кг*</span></div>
            <div className="inspector-row"><span className="muted">Сортамент труб/листов</span><span className="font-mono text-slate-300">{steelCount} позиций</span></div>
            <div className="inspector-row border-0"><span className="muted">Размеры проекта</span><span className="font-mono text-slate-300">1600 × 2000 мм</span></div>
          </div>
          <p className="mt-1 text-[8px] leading-3 text-slate-600">* Вес комплектующих и матраса рассчитывается отдельно в спецификации. Проверка не заменяет инженерный расчёт прочности.</p>
        </section>
      </div>
      <div className="flex h-[25px] items-center justify-between border-t border-white/[.06] px-3 text-[9px] text-slate-600">
        <span>Режим: <span className="text-slate-400">{tool}</span></span><span>мм · кг · ГОСТ РФ</span>
      </div>
    </aside>
  );
}
