import { Injectable, inject } from '@angular/core';
import { getSpartaDb } from './sparta-db';
import { WorkoutStorageService } from './workout-storage.service';
import { TemplateStorageService } from './template-storage.service';
import { Workout } from '../models/workout.model';
import { SessionTemplate } from '../models/session-template.model';

export interface SpartaExport {
  app: 'sparta';
  version: 1;
  exportedAt: string;
  templates: SessionTemplate[];
  workouts: Workout[];
}

export type ImportMode = 'merge' | 'replace';

export interface ImportResult {
  templates: number;
  workouts: number;
}

@Injectable({ providedIn: 'root' })
export class DataTransferService {
  private workoutStorage = inject(WorkoutStorageService);
  private templateStorage = inject(TemplateStorageService);

  async buildExport(): Promise<SpartaExport> {
    const db = await getSpartaDb();
    const [templates, workouts] = await Promise.all([
      db.getAll('templates') as Promise<SessionTemplate[]>,
      db.getAll('workouts') as Promise<Workout[]>,
    ]);
    return {
      app: 'sparta',
      version: 1,
      exportedAt: new Date().toISOString(),
      templates,
      workouts,
    };
  }

  /** Télécharge (ou partage sur mobile) un fichier JSON contenant programmes + séances. */
  async exportToFile(): Promise<void> {
    const data = await this.buildExport();
    const json = JSON.stringify(data, null, 2);
    const date = new Date().toISOString().slice(0, 10);
    const fileName = `sparta-export-${date}.json`;
    const blob = new Blob([json], { type: 'application/json' });

    // Sur mobile, le partage natif est plus pratique (envoi par mail, Drive, messagerie…)
    const file = new File([blob], fileName, { type: 'application/json' });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    const isTouch = window.matchMedia('(pointer: coarse)').matches;
    if (isTouch && nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: 'Export Sparta' });
        return;
      } catch (err) {
        if ((err as DOMException)?.name === 'AbortError') return;
        // sinon on retombe sur le téléchargement classique
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Copie l'export dans le presse-papier (pratique pour le coller dans une conversation). */
  async exportToClipboard(): Promise<void> {
    const data = await this.buildExport();
    await navigator.clipboard.writeText(JSON.stringify(data));
  }

  async importFromFile(file: File, mode: ImportMode): Promise<ImportResult> {
    const text = await file.text();
    let data: SpartaExport;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('Fichier illisible (JSON invalide).');
    }
    if (data?.app !== 'sparta' || !Array.isArray(data.templates) || !Array.isArray(data.workouts)) {
      throw new Error("Ce fichier n'est pas un export Sparta.");
    }

    const db = await getSpartaDb();
    const tx = db.transaction(['templates', 'workouts'], 'readwrite');
    const tStore = tx.objectStore('templates');
    const wStore = tx.objectStore('workouts');

    if (mode === 'replace') {
      await Promise.all([tStore.clear(), wStore.clear()]);
    }

    // En mode fusion, les ID d'origine peuvent entrer en collision : on recrée les ID
    // et on remappe templateId des séances vers les nouveaux programmes.
    // En fusion, on ignore ce qui existe déjà (même date de création) pour éviter les doublons.
    const existingT = mode === 'merge' ? ((await tStore.getAll()) as SessionTemplate[]) : [];
    const existingW = mode === 'merge' ? ((await wStore.getAll()) as Workout[]) : [];
    const tKey = (t: SessionTemplate) => `${t.name}|${t.createdAt}`;
    const wKey = (w: Workout) => `${w.date}|${w.createdAt}`;
    const seenT = new Map(existingT.map(t => [tKey(t), t.id!]));
    const seenW = new Set(existingW.map(wKey));

    const idMap = new Map<number, number>();
    let addedT = 0;
    let addedW = 0;
    for (const t of data.templates) {
      const { id, ...rest } = t;
      const dup = seenT.get(tKey(t));
      if (dup != null) {
        if (id != null) idMap.set(id, dup);
        continue;
      }
      const newId = mode === 'replace' && id != null
        ? ((await tStore.put({ ...rest, id })) as number)
        : ((await tStore.add(rest)) as number);
      if (id != null) idMap.set(id, newId);
      addedT++;
    }
    for (const w of data.workouts) {
      if (seenW.has(wKey(w))) continue;
      const { id, ...rest } = w;
      const templateId = rest.templateId != null ? idMap.get(rest.templateId) ?? rest.templateId : undefined;
      const record = { ...rest, templateId };
      if (mode === 'replace' && id != null) await wStore.put({ ...record, id });
      else await wStore.add(record);
      addedW++;
    }
    await tx.done;

    await Promise.all([this.workoutStorage.loadAll(), this.templateStorage.loadAll()]);
    return { templates: addedT, workouts: addedW };
  }
}
