import { useMemo, useState } from 'react';
import {
  Armchair,
  BedDouble,
  Bolt,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Plus,
  Search,
  Shield,
  Sofa,
  Warehouse,
  Wrench,
} from 'lucide-react';
import {
  ACCORDION_MECHANISMS,
  BEARINGS,
  CASTERS,
  FASTENER_SIZES,
  MATTRESS_FIRMNESS,
  MATTRESS_SIZES,
  MATTRESS_THICKNESSES,
  SLAT_LENGTHS,
  SLAT_WIDTHS,
  STEEL_PROFILES,
  findProfile,
  profileMassKg,
  slatMassKg,
  type SteelProfile,
} from '../../data/gostCatalog';
import type { Part } from '../../model/types';
import { PRESET_CATALOG } from '../../model/preset';
import { useCADStore } from '../../store/useCADStore';

const tabDefs = [
  { id: 'steel' as const, label: 'Прокат', Icon: Box },
  { id: 'fasteners' as const, label: 'Крепёж', Icon: Bolt },
  { id: 'furniture' as const, label: 'Мебель', Icon: Armchair },
  { id: 'mattresses' as const, label: 'Матрасы', Icon: BedDouble },
  { id: 'presets' as const, label: 'Пресеты', Icon: Warehouse },
];

function toPart(profile: SteelProfile, length: number, cutAngle: 90 | 45): Part {
  const n = useCADStore.getState().project.parts.filter((p) => p.type === 'profile').length;
  const side = n % 2 === 0 ? -1 : 1;
  return {
    id: `part-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: `${profile.name} · рез ${length} мм`,
    type: 'profile',
    profileId: profile.id,
    kind: profile.kind,
    length,
    cutAngle,
    dims: { h: profile.h, b: profile.b, s: profile.s, r: profile.r },
    position: [side * 930, 160, 860],
    rotation: [0, 0, 0],
    groupId: 'base',
    massKg: profileMassKg(profile, length),
    holes: [],
    kinematic: 'none',
  };
}

export function CatalogPanel() {
  const tab = useCADStore((s) => s.activeLeftTab);
  const setTab = useCADStore((s) => s.setActiveLeftTab);
  const addPart = useCADStore((s) => s.addPart);
  const addToast = useCADStore((s) => s.addToast);
  const loadPreset = useCADStore((s) => s.loadPreset);
  const [query, setQuery] = useState('');
  const [profileId, setProfileId] = useState('square_30x30x2');
  const [length, setLength] = useState(800);
  const [angle, setAngle] = useState<90 | 45>(90);
  const [mattressSize, setMattressSize] = useState('1600×1000 (секция)');
  const [mattressHeight, setMattressHeight] = useState(180);
  const [firmness, setFirmness] = useState('medium');
  const [slatWidth, setSlatWidth] = useState(53);
  const [slatLength, setSlatLength] = useState(790);
  const [openSections, setOpenSections] = useState<Set<string>>(new Set(['Труба квадратная', 'Труба прямоугольная', 'Уголок', 'Полоса', 'Лист', 'Направляющий профиль']));
  const [fastenerSection, setFastenerSection] = useState<'bolts' | 'bearings'>('bolts');

  const filteredSteel = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return STEEL_PROFILES.filter((p) => !needle || `${p.name} ${p.gost}`.toLowerCase().includes(needle));
  }, [query]);
  const activeProfile = findProfile(profileId) ?? STEEL_PROFILES[0];

  const addSteel = () => {
    if (!activeProfile) return;
    const p = toPart(activeProfile, length, angle);
    addPart(p);
    addToast(`Добавлено ${activeProfile.shortName} · ${length} мм`, 'success');
  };

  const addFurniturePart = (type: 'slat' | 'caster' | 'bearing', specId: string) => {
    const parts = useCADStore.getState().project.parts;
    const side = parts.length % 2 === 0 ? -1 : 1;
    let part: Part;
    if (type === 'slat') {
      part = {
        id: `slat-${Date.now()}`, name: `Ламель берёзовая ${slatWidth}×8×${slatLength} мм`, type: 'slat',
        length: slatLength, dims: { h: 8, b: slatWidth, s: 8, r: 0 },
        position: [side * 1000, 160, 1000], rotation: [0, 0, 0], groupId: 'base',
        massKg: slatMassKg(slatWidth, 8, slatLength), holes: [], kinematic: 'none',
      };
    } else if (type === 'caster') {
      const spec = CASTERS.find((c) => c.id === specId)!;
      part = {
        id: `caster-${Date.now()}`, name: spec.name, type: 'caster', length: spec.wheelDiameter,
        dims: { h: spec.totalHeight, b: spec.wheelDiameter, s: 4, r: 0 },
        position: [side * 900, 100, 1000], rotation: [0, 0, 0], groupId: 'base',
        massKg: spec.massKg, holes: [], casterId: spec.id, kinematic: 'none',
      };
    } else {
      const spec = BEARINGS.find((b) => b.id === specId)!;
      part = {
        id: `bearing-${Date.now()}`, name: spec.name, type: 'bearing', length: spec.B,
        dims: { h: spec.D, b: spec.d, s: spec.B, r: 0 },
        position: [side * 930, 250, 1000], rotation: [0, 0, 0], groupId: 'base',
        massKg: spec.massKg, holes: [], bearingId: spec.id, kinematic: 'none',
      };
    }
    addPart(part);
    addToast(`Добавлено: ${part.name}`, 'success');
  };

  const addFastener = (type: Part['type'], sizeId: string) => {
    const fast = FASTENER_SIZES.find((f) => f.id === sizeId)!;
    const parts = useCADStore.getState().project.parts;
    const idx = parts.filter((p) => p.type === type).length;
    const typeName = type === 'bolt' ? `Болт ${fast.name}×${fast.lengths[0]}` : type === 'nut' ? `Гайка ${fast.name}` : type === 'washer' ? `Шайба ${fast.name}` : `Самоконтрящаяся гайка ${fast.name}`;
    const length = type === 'bolt' ? fast.lengths[0] : type === 'washer' ? 2 : fast.d * 0.8;
    const mass = type === 'bolt' ? fast.boltMass(length) : type === 'nut' ? fast.nutMass : type === 'washer' ? fast.washerMass : fast.lockNutMass;
    addPart({
      id: `fastener-${Date.now()}-${idx}`, name: typeName, type, length,
      dims: { h: fast.s, b: fast.d, s: length, r: 0 },
      position: [900 + idx * 35, 130, 920], rotation: [0, 0, 0], groupId: 'base', massKg: mass,
      holes: [], fastener: { sizeId, fastenerKind: type === 'lockNut' ? 'lockNut' : type === 'nut' ? 'nut' : type === 'washer' ? 'washer' : 'bolt' },
      kinematic: 'none', noCollide: true,
    });
    addToast(`Добавлено: ${typeName}`, 'success');
  };

  const addMattress = () => {
    const selected = MATTRESS_SIZES.find((s) => s.label === mattressSize) ?? MATTRESS_SIZES[3];
    const section = selected.group === 'section';
    const part: Part = {
      id: `mattress-${Date.now()}`, name: `Матрас ${selected.w}×${selected.l}×${mattressHeight} мм`, type: 'mattress',
      length: selected.l, dims: { h: mattressHeight, b: selected.w, s: mattressHeight, r: 15 },
      position: [0, 350, 1000], rotation: [0, 0, 0], groupId: 'base', massKg: 0, holes: [],
      mattress: { w: selected.w, l: selected.l, h: mattressHeight, firmness }, kinematic: 'none',
    };
    addPart(part);
    addToast(`Добавлен матрас ${selected.w}×${selected.l}×${mattressHeight} мм`, 'success');
    void section;
  };

  const addPreset = (id: string) => {
    const preset = PRESET_CATALOG.find((p) => p.id === id);
    if (preset) {
      loadPreset(preset.getProject());
      addToast(`Загружен пресет: ${preset.name}`, 'success');
    }
  };

  const groupedProfiles = useMemo(() => {
    const groups: [string, typeof STEEL_PROFILES][] = [
      ['Труба квадратная', filteredSteel.filter((p) => p.kind === 'square')],
      ['Труба прямоугольная', filteredSteel.filter((p) => p.kind === 'rect')],
      ['Уголок равнополочный', filteredSteel.filter((p) => p.kind === 'angle')],
      ['Полоса стальная', filteredSteel.filter((p) => p.kind === 'strip')],
      ['Лист горячекатаный', filteredSteel.filter((p) => p.kind === 'sheet')],
      ['Направляющий профиль', filteredSteel.filter((p) => p.kind === 'channel')],
    ];
    return groups.filter(([, items]) => items.length);
  }, [filteredSteel]);

  return (
    <aside className="left-panel panel flex h-full w-[286px] shrink-0 flex-col border-r border-cad-line">
      <div className="flex h-[44px] items-center justify-between border-b border-white/[.06] px-3">
        <div className="section-title"><Warehouse size={13} className="text-cad-accent" /> Каталог ГОСТ</div>
        <span className="rounded bg-[#202a36] px-1.5 py-0.5 font-mono text-[9px] text-slate-500">ГОСТ РФ</span>
      </div>
      <div className="grid grid-cols-5 border-b border-white/[.06]">
        {tabDefs.map(({ id, label, Icon }) => (
          <button key={id} onClick={() => { setTab(id); setQuery(''); }} className={`tab-button ${tab === id ? 'tab-button-active' : ''}`} title={label}>
            <Icon size={14} strokeWidth={1.7} />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-4 pt-3">
        {tab === 'steel' && (
          <>
            <div className="relative mb-3">
              <Search size={13} className="absolute left-2.5 top-2.5 text-slate-600" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск сортамента…" className="field-input pl-8" />
            </div>
            <div className="mb-2 grid grid-cols-2 gap-2">
              <div>
                <label className="field-label">Длина реза, мм</label>
                <input type="number" min={1} step={1} value={length} onChange={(e) => setLength(Math.max(1, Math.round(Number(e.target.value) || 1)))} className="field-input" />
              </div>
              <div>
                <label className="field-label">Запил торцов</label>
                <select value={angle} onChange={(e) => setAngle(Number(e.target.value) as 45 | 90)} className="field-select">
                  <option value={90}>90° / 90°</option>
                  <option value={45}>45° / 45°</option>
                </select>
              </div>
            </div>
            <button onClick={addSteel} className="mb-3 flex h-8 w-full items-center justify-center gap-1.5 rounded bg-amber-500/90 text-[10px] font-semibold text-[#17120a] transition hover:bg-amber-400">
              <Plus size={13} /> Добавить {activeProfile?.shortName}
            </button>
            <div className="mb-3 rounded border border-white/[.06] bg-[#111821] px-2.5 py-2 text-[9px] text-slate-500">
              <div className="flex justify-between"><span>{activeProfile?.gost ?? 'Сортамент ГОСТ'}</span><span>{activeProfile?.kgPerM?.toFixed(3)} кг/м</span></div>
              <div className="mt-1 flex justify-between"><span>Масса отрезка</span><span className="font-mono text-slate-300">{activeProfile ? profileMassKg(activeProfile, length).toFixed(3) : '—'} кг</span></div>
            </div>
            <div className="space-y-2">
              {groupedProfiles.map(([group, items]) => (
                <section key={group} className="overflow-hidden rounded-md border border-white/[.055]">
                  <button onClick={() => setOpenSections((prev) => { const next = new Set(prev); if (next.has(group)) next.delete(group); else next.add(group); return next; })} className="flex w-full items-center justify-between bg-[#141c26] px-2.5 py-2 text-left text-[10px] font-semibold text-slate-400 hover:text-slate-200">
                    <span>{group}<span className="ml-1.5 font-mono text-[9px] text-slate-600">{items.length}</span></span>
                    {openSections.has(group) ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </button>
                  {openSections.has(group) && <div className="space-y-1 p-1.5">
                    {items.map((p) => (
                      <button key={p.id} onClick={() => setProfileId(p.id)} onDoubleClick={addSteel} className={`catalog-card ${profileId === p.id ? 'border-amber-500/35 bg-amber-500/[.07]' : ''}`}>
                        <span className="min-w-0">
                          <span className="block truncate text-[10px] text-slate-300">{p.shortName}</span>
                          <span className="mt-0.5 block truncate font-mono text-[8px] text-slate-600">{p.gost}</span>
                        </span>
                        <span className="shrink-0 font-mono text-[9px] text-slate-500">{p.kgPerM.toFixed(2)} кг/м</span>
                      </button>
                    ))}
                  </div>}
                </section>
              ))}
            </div>
            <p className="mt-3 px-1 text-[9px] leading-4 text-slate-600">Плотность стали ρ = 7850 кг/м³. Трубы показаны с реальной стенкой и радиусом скругления R=2S.</p>
          </>
        )}

        {tab === 'fasteners' && (
          <>
            <div className="mb-3 flex rounded bg-[#111821] p-1">
              <button onClick={() => setFastenerSection('bolts')} className={`flex-1 rounded px-2 py-1.5 text-[10px] ${fastenerSection === 'bolts' ? 'bg-cad-700 text-slate-100' : 'text-slate-500'}`}><Bolt className="mr-1 inline" size={12} /> Болты</button>
              <button onClick={() => setFastenerSection('bearings')} className={`flex-1 rounded px-2 py-1.5 text-[10px] ${fastenerSection === 'bearings' ? 'bg-cad-700 text-slate-100' : 'text-slate-500'}`}><CircleDot className="mr-1 inline" size={12} /> Подшипники</button>
            </div>
            {fastenerSection === 'bolts' ? (
              <div className="space-y-2">
                <div className="rounded border border-white/[.06] bg-[#111821] p-2.5 text-[9px] text-slate-500">Шестигранные болты ГОСТ 7798-70 / ISO 4017<br />Гайки ГОСТ 5915-70 · шайбы ГОСТ 11371-78</div>
                {FASTENER_SIZES.map((f) => (
                  <div key={f.id} className="rounded-md border border-white/[.06] bg-[#141c26] p-2.5">
                    <div className="mb-2 flex items-center justify-between"><span className="font-mono text-[12px] font-semibold text-slate-200">{f.name}</span><span className="text-[9px] text-slate-600">S={f.s} мм · Ø отверстия {f.clearanceHole}</span></div>
                    <div className="mb-2 flex flex-wrap gap-1">{f.lengths.map((l) => <span key={l} className="rounded bg-[#0b1016] px-1.5 py-1 font-mono text-[9px] text-slate-500">{l}</span>)}</div>
                    <div className="grid grid-cols-3 gap-1">
                      <button onClick={() => addFastener('bolt', f.id)} className="small-button !px-1.5 !py-1 text-[9px]">+ Болт</button>
                      <button onClick={() => addFastener('nut', f.id)} className="small-button !px-1.5 !py-1 text-[9px]">+ Гайка</button>
                      <button onClick={() => addFastener('washer', f.id)} className="small-button !px-1.5 !py-1 text-[9px]">+ Шайба</button>
                    </div>
                    <button onClick={() => addFastener('lockNut', f.id)} className="mt-1 w-full text-[9px] text-slate-600 hover:text-slate-300">+ Самоконтрящаяся гайка DIN 985</button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {BEARINGS.map((b) => (
                  <div key={b.id} className="rounded-md border border-white/[.06] bg-[#141c26] p-2.5">
                    <div className="flex items-center justify-between"><span className="text-[10px] font-medium text-slate-200">{b.name}</span><span className="rounded bg-teal-500/10 px-1.5 py-0.5 font-mono text-[9px] text-teal-300">{b.d}×{b.D}×{b.B}</span></div>
                    <p className="mt-1 text-[8px] text-slate-600">{b.gost} · {b.gostNumber}</p>
                    <button onClick={() => addFurniturePart('bearing', b.id)} className="small-button mt-2 w-full !py-1.5"><Plus size={11} /> Добавить подшипник</button>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {tab === 'furniture' && (
          <div className="space-y-3">
            <div className="rounded-md border border-white/[.06] bg-[#141c26] p-3">
              <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold text-slate-200"><Sofa size={14} className="text-amber-300" /> Берёзовые ламели</div>
              <p className="mb-3 text-[9px] leading-4 text-slate-500">Гнутоклееная берёза · ГОСТ 21178-2006 · пластиковые накладные / врезные держатели</p>
              <div className="mb-2 grid grid-cols-2 gap-2">
                <div><label className="field-label">Ширина, мм</label><select className="field-select" value={slatWidth} onChange={(e) => setSlatWidth(Number(e.target.value))}>{SLAT_WIDTHS.map((w) => <option key={w}>{w}</option>)}</select></div>
                <div><label className="field-label">Длина, мм</label><select className="field-select" value={slatLength} onChange={(e) => setSlatLength(Number(e.target.value))}>{SLAT_LENGTHS.map((l) => <option key={l}>{l}</option>)}</select></div>
              </div>
              <div className="mb-2 flex justify-between text-[9px] text-slate-600"><span>Толщина 8 мм</span><span>{slatMassKg(slatWidth, 8, slatLength).toFixed(3)} кг/шт</span></div>
              <button onClick={() => addFurniturePart('slat', '')} className="small-button w-full"><Plus size={12} /> Добавить ламель</button>
            </div>
            <div className="rounded-md border border-white/[.06] bg-[#141c26] p-3">
              <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold text-slate-200"><CircleDot size={14} className="text-sky-300" /> Поворотные опоры</div>
              <p className="mb-2 text-[9px] text-slate-600">Колёса полиуретан · промышленная / мебельная опора</p>
              <div className="space-y-1.5">{CASTERS.map((c) => (
                <button key={c.id} onClick={() => addFurniturePart('caster', c.id)} className="catalog-card">
                  <span className="min-w-0"><span className="block truncate text-[9px] text-slate-300">Ø{c.wheelDiameter} мм · H={c.totalHeight} мм</span><span className="block text-[8px] text-slate-600">{c.loadKg} кг / опора{c.withBrake ? ' · тормоз' : ''}</span></span><Plus size={12} className="shrink-0 text-slate-600" />
                </button>
              ))}</div>
            </div>
            <div className="rounded border border-emerald-500/10 bg-emerald-500/[.04] p-2.5 text-[9px] leading-4 text-slate-500"><Shield size={12} className="mr-1 inline text-emerald-300" /> В модели пресета установлены 28 парных ламелей на секцию и 8 опор Ø75 под рундуком и сиденьем.</div>
          </div>
        )}

        {tab === 'mattresses' && (
          <div className="space-y-3">
            <div className="rounded-md border border-white/[.06] bg-[#141c26] p-3">
              <div className="mb-2 flex items-center gap-2 text-[10px] font-semibold text-slate-200"><BedDouble size={14} className="text-sky-300" /> Матрасы (стандарт РФ)</div>
              <label className="field-label">Размер, ширина × длина</label>
              <select className="field-select mb-2" value={mattressSize} onChange={(e) => setMattressSize(e.target.value)}>{MATTRESS_SIZES.map((s) => <option key={s.label}>{s.label}</option>)}</select>
              <label className="field-label">Высота, мм</label>
              <select className="field-select mb-2" value={mattressHeight} onChange={(e) => setMattressHeight(Number(e.target.value))}>{MATTRESS_THICKNESSES.map((h) => <option key={h}>{h}</option>)}</select>
              <label className="field-label">Жёсткость / деформация</label>
              <select className="field-select mb-3" value={firmness} onChange={(e) => setFirmness(e.target.value)}>{MATTRESS_FIRMNESS.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select>
              <button onClick={addMattress} className="small-button w-full"><Plus size={12} /> Добавить матрас</button>
            </div>
            <div className="rounded-md border border-white/[.06] bg-[#141c26] p-3">
              <div className="text-[10px] font-semibold text-slate-200">Механизмы для сравнения</div>
              <div className="mt-2 space-y-1">{ACCORDION_MECHANISMS.map((m) => <button key={m.id} onClick={() => addToast(`${m.name}: ${m.description}`, 'info')} className="catalog-card"><span className="text-[9px] text-slate-400">{m.name}</span><ChevronRight size={12} className="text-slate-600" /></button>)}</div>
            </div>
          </div>
        )}

        {tab === 'presets' && (
          <div className="space-y-2">
            <div className="rounded border border-amber-500/20 bg-amber-500/[.05] p-2.5 text-[9px] leading-4 text-amber-100/70">Сцена сразу загружается с параметрическим пресетом. Выберите схему для замены проекта.</div>
            {PRESET_CATALOG.map((p, i) => (
              <button key={p.id} onClick={() => addPreset(p.id)} className="w-full rounded-md border border-white/[.06] bg-[#141c26] p-3 text-left transition hover:border-amber-500/30 hover:bg-[#192331]">
                <div className="mb-1 flex items-center justify-between"><span className="text-[10px] font-semibold text-slate-200">{p.name}</span>{i === 0 ? <Check size={13} className="text-emerald-400" /> : <ChevronRight size={12} className="text-slate-600" />}</div>
                <p className="text-[9px] leading-4 text-slate-500">{p.description}</p>
                {i === 0 && <span className="mt-2 inline-flex rounded bg-emerald-500/10 px-1.5 py-0.5 text-[8px] font-mono text-emerald-300">ПО УМОЛЧАНИЮ</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex h-[25px] items-center justify-between border-t border-white/[.06] px-3 text-[9px] text-slate-600">
        <span>{tab === 'steel' ? `${filteredSteel.length} позиций сортамента` : 'Каталог комплектующих'}</span>
        <span className="font-mono">ρ ст. 7850 кг/м³</span>
      </div>
    </aside>
  );
}
