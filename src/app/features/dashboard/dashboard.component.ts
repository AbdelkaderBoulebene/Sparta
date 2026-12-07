import { Component, inject, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { WorkoutStorageService } from '../../core/services/workout-storage.service';
import { DataTransferService, ImportMode } from '../../core/services/data-transfer.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [RouterLink, DatePipe, MatCardModule, MatButtonModule, MatIconModule, MatSnackBarModule],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  private storage = inject(WorkoutStorageService);

  readonly stats = computed(() => this.storage.getStats());
  readonly recentWorkouts = computed(() => this.storage.workouts().slice(0, 3));

  private transfer = inject(DataTransferService);
  private snackBar = inject(MatSnackBar);
  readonly busy = signal(false);
  private pendingMode: ImportMode = 'merge';

  async exportData(): Promise<void> {
    this.busy.set(true);
    try {
      await this.transfer.exportToFile();
    } catch {
      this.snackBar.open("Échec de l'export", 'OK', { duration: 3000 });
    } finally {
      this.busy.set(false);
    }
  }

  async copyData(): Promise<void> {
    try {
      await this.transfer.exportToClipboard();
      this.snackBar.open('Données copiées dans le presse-papier', 'OK', { duration: 3000 });
    } catch {
      this.snackBar.open('Copie impossible sur cet appareil', 'OK', { duration: 3000 });
    }
  }

  pickImport(input: HTMLInputElement, mode: ImportMode): void {
    if (mode === 'replace' && !confirm('Remplacer TOUTES les données de cet appareil par le fichier importé ?')) {
      return;
    }
    this.pendingMode = mode;
    input.value = '';
    input.click();
  }

  async onImportFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.busy.set(true);
    try {
      const r = await this.transfer.importFromFile(file, this.pendingMode);
      this.snackBar.open(`Import réussi : ${r.templates} programme(s), ${r.workouts} séance(s)`, 'OK', { duration: 4000 });
    } catch (e) {
      this.snackBar.open((e as Error).message || "Échec de l'import", 'OK', { duration: 4000 });
    } finally {
      this.busy.set(false);
    }
  }
}
