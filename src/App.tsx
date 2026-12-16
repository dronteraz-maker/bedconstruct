import { useEffect } from 'react';
import { CADScene } from './components/scene/CADScene';
import { CatalogPanel } from './components/ui/CatalogPanel';
import { InspectorPanel } from './components/ui/InspectorPanel';
import { Dialogs, Toast } from './components/ui/Dialogs';
import { StatusBar, TopBar } from './components/ui/TopBar';
import { useCADStore } from './store/useCADStore';
import type { ToolMode } from './model/types';

export default function App() {
  const setTool = useCADStore((s) => s.setTool);
  const selectedIds = useCADStore((s) => s.selectedIds);
  const deleteSelected = useCADStore((s) => s.deleteSelected);
  const duplicateSelected = useCADStore((s) => s.duplicateSelected);
  const setPlaying = useCADStore((s) => s.setPlaying);
  const playing = useCADStore((s) => s.playing);
  const openModal = useCADStore((s) => s.openModal);
  const addToast = useCADStore((s) => s.addToast);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (typing) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
        event.preventDefault();
        duplicateSelected();
        return;
      }
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedIds.length) {
        event.preventDefault();
        deleteSelected();
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        setPlaying(!useCADStore.getState().playing);
        return;
      }
      const tools: Record<string, ToolMode> = { v: 'select', g: 'move', d: 'drill', w: 'weld', h: 'hinge' };
      const next = tools[event.key.toLowerCase()];
      if (next) {
        setTool(next);
        addToast(`Инструмент: ${next}`, 'info');
      }
      if (event.key === '?') openModal('shortcuts');
      if (event.key === 'Escape') {
        setTool('select');
        openModal(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addToast, deleteSelected, duplicateSelected, openModal, playing, selectedIds.length, setPlaying, setTool]);

  return (
    <main className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-cad-950 text-slate-200">
      <TopBar />
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <CatalogPanel />
        <section className="relative min-w-0 flex-1 overflow-hidden">
          <CADScene />
        </section>
        <InspectorPanel />
      </div>
      <StatusBar />
      <Dialogs />
      <Toast />
    </main>
  );
}
