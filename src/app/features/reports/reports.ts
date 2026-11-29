import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  ReactiveFormsModule,
  FormBuilder,
  FormGroup,
  Validators,
  AbstractControl,
  ValidationErrors
} from '@angular/forms';
import { InputTextModule } from 'primeng/inputtext';
import {
  DialogComponent,
  ButtonComponent,
  FormFieldComponent,
  ErrorDialogComponent
} from '@shared';
import { ReportService } from '@shared';

/** Valida se o controle tem valor no formato dd/mm/aaaa e se é uma data real. */
function dateFormatValidator(control: AbstractControl): ValidationErrors | null {
  const val: string = control.value ?? '';
  if (!val) return null;

  const regex = /^(\d{2})\/(\d{2})\/(\d{4})$/;
  const match = regex.exec(val);
  if (!match) return { invalidDate: 'Formato inválido. Use DD/MM/AAAA' };

  const day = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const year = parseInt(match[3], 10);

  if (month < 1 || month > 12) return { invalidDate: 'Mês inválido (01–12)' };
  if (day < 1 || day > 31)     return { invalidDate: 'Dia inválido (01–31)' };
  if (year < 2000 || year > 2100) return { invalidDate: 'Ano fora do intervalo permitido' };

  // Verifica se a data existe de verdade (ex: 31/02/2024 é inválido)
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return { invalidDate: 'Data inexistente' };
  }

  return null;
}

interface ReportCard {
  id: string;
  title: string;
  description: string;
  icon: string;
  params: string[];
}

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    InputTextModule,
    DialogComponent,
    ButtonComponent,
    FormFieldComponent,
    ErrorDialogComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './reports.html',
  styleUrl: './reports.css'
})
export class Reports {
  private readonly fb = inject(FormBuilder);
  private readonly reportService = inject(ReportService);

  readonly loading = signal<boolean>(false);
  readonly periodDialogVisible = signal<boolean>(false);
  readonly errorDialogVisible = signal<boolean>(false);
  readonly currentError = signal<unknown>(null);
  readonly errorFallbackMessage = signal<string>('Não foi possível gerar o relatório.');

  private activeReport: ReportCard | null = null;

  readonly reportCards: ReportCard[] = [
    {
      id: 'transactions-by-period',
      title: 'Movimentações por Período',
      description: 'Extrato completo de entradas e saídas de estoque filtrado por intervalo de datas, com apuração de CMV.',
      icon: 'pi pi-calendar-clock',
      params: ['data_inicio', 'data_fim']
    }
  ];

  readonly periodForm: FormGroup = this.fb.group({
    dataInicio: ['', [Validators.required, dateFormatValidator]],
    dataFim: ['', [Validators.required, dateFormatValidator]]
  });

  openReport(card: ReportCard): void {
    this.activeReport = card;
    this.periodForm.reset();
    this.periodDialogVisible.set(true);
  }

  /**
   * Aplica máscara automática DD/MM/AAAA enquanto o usuário digita.
   * Mantém a posição do cursor correta ao editar no meio do texto.
   */
  applyDateMask(event: Event, controlName: string): void {
    const input = event.target as HTMLInputElement;
    const rawValue = input.value;

    // Conta quantos dígitos existem ANTES da posição atual do cursor
    const cursorPos = input.selectionStart ?? rawValue.length;
    let digitsBeforeCursor = 0;
    for (let i = 0; i < cursorPos && i < rawValue.length; i++) {
      if (/\d/.test(rawValue[i])) digitsBeforeCursor++;
    }

    // Remove tudo que não for dígito
    let digits = rawValue.replace(/\D/g, '');

    // Limita a 8 dígitos (ddmmyyyy)
    if (digits.length > 8) digits = digits.slice(0, 8);

    // Aplica as barras: dd/mm/yyyy
    let masked = digits;
    if (digits.length > 4) {
      masked = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4, 8)}`;
    } else if (digits.length > 2) {
      masked = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }

    // Calcula nova posição do cursor: avança na string mascarada
    // até encontrar o mesmo número de dígitos que havia antes do cursor
    let newCursorPos = 0;
    let digitCount = 0;
    for (let i = 0; i < masked.length; i++) {
      if (/\d/.test(masked[i])) digitCount++;
      if (digitCount >= digitsBeforeCursor) {
        newCursorPos = i + 1;
        break;
      }
    }
    // Se não encontrou dígitos suficientes, cursor vai ao final
    if (digitCount < digitsBeforeCursor) newCursorPos = masked.length;

    // Atualiza o input nativo e o form control
    input.value = masked;
    const ctrl = this.periodForm.get(controlName);
    ctrl?.setValue(masked, { emitEvent: true });
    ctrl?.markAsDirty();

    // Restaura a posição correta do cursor
    requestAnimationFrame(() => {
      input.setSelectionRange(newCursorPos, newCursorPos);
    });
  }

  /** Retorna a mensagem de erro do campo, ou null se não houver. */
  fieldError(controlName: string): string | null {
    const ctrl = this.periodForm.get(controlName);
    if (!ctrl || !(ctrl.dirty || ctrl.touched) || ctrl.valid) return null;
    if (ctrl.errors?.['required']) return 'Este campo é obrigatório.';
    if (ctrl.errors?.['invalidDate']) return ctrl.errors['invalidDate'] as string;
    return 'Valor inválido.';
  }

  /** Converte DD/MM/AAAA → AAAA-MM-DD para envio à API. */
  private toApiDate(ddmmyyyy: string): string {
    const [dd, mm, yyyy] = ddmmyyyy.split('/');
    return `${yyyy}-${mm}-${dd}`;
  }

  generateReport(): void {
    this.periodForm.markAllAsTouched();
    if (this.periodForm.invalid) return;

    const { dataInicio, dataFim } = this.periodForm.value;

    this.loading.set(true);

    this.reportService.generateReport({
      params: {
        data_inicio: this.toApiDate(dataInicio as string),
        data_fim: this.toApiDate(dataFim as string)
      }
    }).subscribe({
      next: (blob) => {
        this.loading.set(false);
        this.periodDialogVisible.set(false);
        this.downloadBlob(blob, `relatorio-movimentacoes_${dataInicio.replace(/\//g, '-')}_${dataFim.replace(/\//g, '-')}.pdf`);
      },
      error: (err) => {
        this.loading.set(false);
        console.error('Erro ao gerar relatório:', err);
        this.currentError.set(err);
        this.errorFallbackMessage.set('Não foi possível gerar o relatório. Verifique o período informado e tente novamente.');
        this.errorDialogVisible.set(true);
      }
    });
  }

  private downloadBlob(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}
