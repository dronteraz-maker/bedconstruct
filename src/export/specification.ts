import { BIRCH_DENSITY_KG_M3, FASTENER_SIZES, MATTRESS_FIRMNESS, STEEL_DENSITY_KG_M3, findProfile } from '../data/gostCatalog';
import type { Part, ProjectState } from '../model/types';
import { computeMass } from '../model/geometry';

export interface CutBar {
  index: number;
  stockLength: number;
  used: number;
  waste: number;
  cuts: { partId: string; name: string; length: number }[];
}

export interface CutPlanGroup {
  profileId: string;
  profileName: string;
  stockLength: number;
  bars: CutBar[];
  totalWaste: number;
  efficiency: number;
}

export interface Specification {
  totalMassKg: number;
  steelMassKg: number;
  woodMassKg: number;
  otherMassKg: number;
  partCount: number;
  counts: { name: string; count: number; massKg: number; standard: string }[];
  cutPlan: CutPlanGroup[];
  warnings: string[];
}

function isSteelPart(p: Part): boolean {
  return p.type === 'profile' || p.type === 'sheetPlate';
}

function standardOf(p: Part): string {
  const profile = p.profileId ? findProfile(p.profileId) : undefined;
  if (profile) return profile.gost;
  if (p.type === 'bolt') return 'ГОСТ 7798-70 / ISO 4017';
  if (p.type === 'nut') return 'ГОСТ 5915-70';
  if (p.type === 'lockNut') return 'DIN 985';
  if (p.type === 'washer') return 'ГОСТ 11371-78';
  if (p.type === 'springWasher') return 'ГОСТ 6402-70';
  if (p.type === 'bearing') return 'ГОСТ 8338-75 / ISO 15';
  if (p.type === 'slat') return 'ГОСТ 21178-2006';
  if (p.type === 'caster') return 'Промышленная поворотная опора';
  return '—';
}

function massOfPart(part: Part): number {
  if (part.type === 'mattress' && part.mattress) {
    const firmness = MATTRESS_FIRMNESS.find((f) => f.id === part.mattress!.firmness) ?? MATTRESS_FIRMNESS[1];
    return (part.mattress.w * part.mattress.l) / 1e6 * firmness.massPerM2Kg;
  }
  return computeMass(part);
}

/** First-fit decreasing cut plan; kerf is explicitly accounted for. */
function optimizeCuts(parts: Part[], kerfMm = 3): CutPlanGroup[] {
  const linears = parts.filter((p) => p.type === 'profile' && p.kind !== 'sheet' && p.length > 0);
  const byProfile = new Map<string, Part[]>();
  for (const p of linears) {
    const key = p.profileId ?? 'custom';
    const group = byProfile.get(key) ?? [];
    group.push(p);
    byProfile.set(key, group);
  }

  const groups: CutPlanGroup[] = [];
  for (const [profileId, items] of byProfile.entries()) {
    const spec = findProfile(profileId);
    if (!spec) continue;
    const sorted = [...items].sort((a, b) => b.length - a.length);
    const bars: CutBar[] = [];
    for (const part of sorted) {
      let target = bars.find((bar) => bar.used + part.length + kerfMm <= bar.stockLength);
      if (!target) {
        target = { index: bars.length + 1, stockLength: spec.stockLength, used: 0, waste: 0, cuts: [] };
        bars.push(target);
      }
      const kerf = target.cuts.length ? kerfMm : 0;
      target.used += part.length + kerf;
      target.cuts.push({ partId: part.id, name: part.name, length: part.length });
    }
    bars.forEach((b) => { b.waste = Math.max(0, b.stockLength - b.used); });
    const totalStock = bars.reduce((sum, b) => sum + b.stockLength, 0);
    const totalUsed = bars.reduce((sum, b) => sum + b.used, 0);
    groups.push({
      profileId,
      profileName: spec.name,
      stockLength: spec.stockLength,
      bars,
      totalWaste: bars.reduce((sum, b) => sum + b.waste, 0),
      efficiency: totalStock ? totalUsed / totalStock : 0,
    });
  }
  return groups.sort((a, b) => a.profileName.localeCompare(b.profileName, 'ru'));
}

export function buildSpecification(project: ProjectState): Specification {
  const countsMap = new Map<string, { name: string; count: number; massKg: number; standard: string }>();
  let totalMassKg = 0;
  let steelMassKg = 0;
  let woodMassKg = 0;
  let otherMassKg = 0;
  const warnings: string[] = [];

  for (const part of project.parts) {
    const mass = massOfPart(part);
    totalMassKg += mass;
    if (isSteelPart(part) || ['bolt', 'nut', 'lockNut', 'washer', 'springWasher', 'bearing', 'axle'].includes(part.type)) steelMassKg += mass;
    else if (part.type === 'slat') woodMassKg += mass;
    else otherMassKg += mass;

    const key = part.type === 'profile' || part.type === 'sheetPlate'
      ? `${part.profileId ?? part.name}`
      : part.type === 'mattress'
        ? `mattress-${part.mattress?.w}-${part.mattress?.l}-${part.mattress?.h}-${part.mattress?.firmness}`
        : part.type === 'slat'
          ? `slat-${part.dims.b}-${part.dims.s}-${part.length}`
          : part.type === 'bolt' || part.type === 'nut' || part.type === 'lockNut' || part.type === 'washer' || part.type === 'springWasher'
            ? `${part.type}-${part.fastener?.sizeId ?? 'unknown'}-${part.length}`
            : part.type === 'bearing'
              ? `bearing-${part.bearingId ?? '6001'}`
              : part.type === 'caster'
                ? `caster-${part.casterId ?? 'caster_75'}`
                : `${part.type}-${part.name}`;
    const group = countsMap.get(key) ?? { name: part.name.replace(/ · .*/, ''), count: 0, massKg: 0, standard: standardOf(part) };
    group.count += 1;
    group.massKg += mass;
    countsMap.set(key, group);
  }

  const cutPlan = optimizeCuts(project.parts);
  const openHoles = project.parts.reduce((count, p) => count + p.holes.length, 0);
  const movingGroups = project.groups.filter((g) => ['seat', 'back', 'link'].includes(g.id));
  if (!project.kinematic.enabled) warnings.push('Кинематическая связь отключена. Положение подвижных элементов не проверяется.');
  if (project.joints.length === 0) warnings.push('В проекте нет зарегистрированных шарнирных/линейных связей.');
  if (openHoles > 0) warnings.push(`Отверстий в модели: ${openHoles}. Проверьте расстояния до кромок по требованиям расчёта соединения.`);
  if (movingGroups.length > 0) warnings.push('Проверка коллизий выполняется по ориентированным ограничивающим объёмам (OBB), это инженерная оценка, а не сертификационный расчёт.');
  if (project.parts.some((p) => p.kind === 'channel' && p.profileId?.startsWith('channel_'))) warnings.push('Направляющий профиль 32×20×2 мм добавлен из параметров исходного пресета; он не входит в перечисленный сортамент труб/уголков ГОСТ.');

  return {
    totalMassKg,
    steelMassKg,
    woodMassKg,
    otherMassKg,
    partCount: project.parts.length,
    counts: [...countsMap.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru')),
    cutPlan,
    warnings,
  };
}

export function projectToJSON(project: ProjectState): string {
  return JSON.stringify({
    format: 'BedConstruct Project',
    schemaVersion: 1,
    units: { length: 'mm', mass: 'kg' },
    exportedAt: new Date().toISOString(),
    project,
  }, null, 2);
}

export function projectFromJSON(text: string): ProjectState {
  const parsed = JSON.parse(text) as { format?: string; schemaVersion?: number; project?: ProjectState } | ProjectState;
  const candidate = 'project' in parsed && parsed.project ? parsed.project : parsed as ProjectState;
  if (!candidate || !Array.isArray(candidate.parts) || !Array.isArray(candidate.groups) || !Array.isArray(candidate.joints) || !candidate.kinematic) {
    throw new Error('Файл не содержит корректный проект BedConstruct.');
  }
  if (!candidate.parts.every((p) => typeof p.id === 'string' && Array.isArray(p.position) && Array.isArray(p.rotation))) {
    throw new Error('Структура деталей в JSON повреждена.');
  }
  return candidate;
}

export function downloadProject(project: ProjectState): void {
  const blob = new Blob([projectToJSON(project)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${project.name.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-|-$/g, '') || 'bedconstruct'}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function downloadSpecificationCSV(project: ProjectState): void {
  const spec = buildSpecification(project);
  const rows = [
    ['Наименование', 'Количество', 'Масса, кг', 'Стандарт'],
    ...spec.counts.map((c) => [c.name, String(c.count), c.massKg.toFixed(3), c.standard]),
  ];
  const csv = '\uFEFF' + rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'bedconstruct-specification.csv';
  a.click();
  URL.revokeObjectURL(url);
}
