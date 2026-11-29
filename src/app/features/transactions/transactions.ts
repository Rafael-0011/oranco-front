import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal
} from '@angular/core';
import { CommonModule, CurrencyPipe, DecimalPipe } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import {
  ProductDTO,
  InventoryTransactionReqDTO,
  InventoryItemView,
  TransactionType,
  EnrichedTransaction,
  toEnrichedTransactionList,
  toInventoryItemViewList,
  toProductViewList
} from '@core';
import {
  ProductService,
  InventoryService,
  InventoryTransactionService,
  DataTableComponent,
  TableColumn,
  CellTemplateDirective,
  ButtonComponent,
  DialogComponent,
  InputComponent,
  SelectComponent,
  SelectOption,
  ErrorDialogComponent,
  NotificationService
} from '@shared';

@Component({
  selector: 'app-transactions',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    CurrencyPipe,
    DecimalPipe,
    DataTableComponent,
    CellTemplateDirective,
    ButtonComponent,
    DialogComponent,
    InputComponent,
    SelectComponent,
    ErrorDialogComponent
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './transactions.html',
  styleUrl: './transactions.css'
})
export class Transactions implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly transactionService = inject(InventoryTransactionService);
  private readonly productService = inject(ProductService);
  private readonly inventoryService = inject(InventoryService);
  private readonly notify = inject(NotificationService);

  readonly TransactionType = TransactionType;

  readonly transactions = signal<EnrichedTransaction[]>([]);
  readonly products = signal<ProductDTO[]>([]);
  readonly productOptionsState = signal<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  readonly inventoryItems = signal<InventoryItemView[]>([]);

  readonly loading = signal<boolean>(false);
  readonly savingTransaction = signal<boolean>(false);
  readonly transactionDialogVisible = signal<boolean>(false);
  readonly errorDialogVisible = signal<boolean>(false);
  readonly currentError = signal<unknown>(null);
  readonly errorFallbackMessage = signal<string>('Não foi possível registrar a movimentação.');

  readonly currentPage = signal<number>(0);
  readonly pageSize = signal<number>(10);
  readonly totalRecords = signal<number>(0);

  private lastPageKey = '';

  readonly transactionType = signal<TransactionType>(TransactionType.INFLOW);
  readonly selectedProdId = signal<number | null>(null);

  readonly columns: TableColumn[] = [
    { field: 'id', header: 'ID', width: '5.5rem', prefix: '#', mono: true, muted: true },
    { field: 'transactionDate', header: 'Data/Hora', type: 'date', width: '11rem' },
    { field: 'productName', header: 'Produto', bold: true },
    { field: 'transactionType', header: 'Tipo', width: '8.5rem', align: 'center' },
    { field: 'quantity', header: 'Quantidade', type: 'number', format: '1.0-3', align: 'right', bold: true },
    { field: 'unitValue', header: 'Valor Unit.', type: 'currency', align: 'right' },
    { field: 'cmv', header: 'CMV Calculado', align: 'right', bold: true },
    { field: 'notes', header: 'Observações / NF', fallback: '—' }
  ];

  readonly transactionForm: FormGroup = this.fb.group({
    productId: [null, [Validators.required]],
    quantity: [null, [Validators.required, Validators.min(0.001)]],
    unitValue: [null, [Validators.required, Validators.min(0.001)]],
    notes: ['']
  });

  readonly isEntry = computed(() => this.transactionType() === TransactionType.INFLOW);

  readonly productSelectOptions = computed<SelectOption<number>[]>(() =>
    this.products().map((p) => ({
      label: `${p.name || 'Produto sem nome'} (${p.barcode || 'S/N'}) - ${p.unitOfMeasure || 'UN'}`,
      value: p.id!
    }))
  );

  readonly productSelectLoading = computed(() => this.productOptionsState() === 'loading');
  readonly productSelectEmptyMessage = computed(() => {
    const state = this.productOptionsState();
    if (state === 'loading' || state === 'idle') return 'Carregando produtos...';
    if (state === 'error') return 'Não foi possível carregar os produtos.';
    return 'Nenhum produto cadastrado.';
  });
  readonly productSelectEmptyActionLabel = computed(() => {
    const state = this.productOptionsState();
    if (state === 'error') return 'Tentar novamente';
    if (state === 'loaded' && this.products().length === 0) return 'Cadastrar produto';
    return '';
  });
  readonly productSelectEmptyActionIcon = computed(() =>
    this.productOptionsState() === 'error' ? 'pi pi-refresh' : 'pi pi-plus'
  );

  readonly selectedInventoryItem = computed<InventoryItemView | undefined>(() => {
    const prodId = this.selectedProdId();
    if (!prodId) return undefined;
    return this.inventoryItems().find((i) => i.productId === prodId);
  });

  readonly calculatedTotal = signal<number>(0);
  readonly calculatedCmv = signal<number>(0);

  constructor() {
    this.transactionForm.valueChanges.subscribe((vals) => {
      const qty = Number(vals.quantity) || 0;
      const unitVal = Number(vals.unitValue) || 0;
      this.calculatedTotal.set(qty * unitVal);

      const avgCost = this.selectedInventoryItem()?.currentAverageCost || unitVal;
      this.calculatedCmv.set(qty * avgCost);
    });

    this.transactionForm.get('productId')?.valueChanges.subscribe((idVal) => {
      const id = idVal ? Number(idVal) : null;
      this.selectedProdId.set(id);

      if (id) {
        const inv = this.inventoryItems().find((i) => i.productId === id);
        if (inv && inv.currentAverageCost > 0) {
          if (!this.transactionForm.get('unitValue')?.value || !this.isEntry()) {
            this.transactionForm.patchValue({ unitValue: inv.currentAverageCost });
          }
        }
      }
    });
  }

  ngOnInit(): void {
    this.loadData();
  }

  loadData(page = this.currentPage(), size = this.pageSize(), force = false): void {
    const key = `${page}-${size}`;
    if (!force && this.lastPageKey === key) return;
    this.lastPageKey = key;

    this.loading.set(true);

    this.transactionService.findAllPage(page, size).subscribe({
      next: (res) => {
        const items = res.content || [];
        this.totalRecords.set(res.totalElements ?? items.length);
        this.currentPage.set(res.page ?? page);
        this.pageSize.set(size);

        // O endpoint já traz os campos enriquecidos (nome, unidade, etc)
        this.transactions.set(toEnrichedTransactionList(items, this.products()));
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Erro ao carregar movimentações paginadas:', err);
        this.lastPageKey = '';
        this.loading.set(false);
        this.notify.error('Falha ao carregar o histórico de transações.');
      }
    });
  }

  onPageChange(event: { page: number; size: number }): void {
    this.currentPage.set(event.page);
    this.pageSize.set(event.size);
    this.loadData(event.page, event.size);
  }

  onOpenTransaction(): void {
    this.loadProductOptions();

    if (this.inventoryItems().length === 0) {
      this.inventoryService.findAll().subscribe({
        next: (invs) => this.inventoryItems.set(toInventoryItemViewList(invs || []))
      });
    }

    this.transactionType.set(TransactionType.INFLOW);
    this.selectedProdId.set(null);

    this.transactionForm.reset({
      productId: null,
      quantity: null,
      unitValue: null,
      notes: ''
    });

    this.transactionDialogVisible.set(true);
  }

  onProductSelectEmptyAction(): void {
    if (this.productOptionsState() === 'error') {
      this.loadProductOptions();
      return;
    }

    if (this.productOptionsState() === 'loaded' && this.products().length === 0) {
      this.transactionDialogVisible.set(false);
      void this.router.navigate(['/products']);
    }
  }

  private loadProductOptions(): void {
    const state = this.productOptionsState();
    if (state === 'loaded' || state === 'loading') return;

    this.productOptionsState.set('loading');
    this.productService.findAll().subscribe({
      next: (prods) => {
        this.products.set(toProductViewList(prods || []));
        this.productOptionsState.set('loaded');
      },
      error: (err) => {
        console.error('Erro ao carregar produtos para movimentação:', err);
        this.productOptionsState.set('error');
      }
    });
  }

  setTransactionType(type: TransactionType): void {
    this.transactionType.set(type);
    if (type === TransactionType.OUTFLOW) {
      const inv = this.selectedInventoryItem();
      if (inv && inv.currentAverageCost > 0) {
        this.transactionForm.patchValue({ unitValue: inv.currentAverageCost });
      }
    }
  }

  fillTotalQuantity(): void {
    const item = this.selectedInventoryItem();
    if (item && item.currentQuantity > 0) {
      const qty = Math.round(item.currentQuantity * 1000) / 1000;
      this.transactionForm.patchValue({ quantity: qty });
      this.transactionForm.get('quantity')?.markAsDirty();
      this.transactionForm.get('quantity')?.markAsTouched();
    }
  }

  onSaveTransaction(): void {
    if (this.transactionForm.invalid) {
      this.transactionForm.markAllAsTouched();
      return;
    }

    const raw = this.transactionForm.value;
    const isEntry = this.isEntry();
    const payload: InventoryTransactionReqDTO = {
      productId: Number(raw.productId),
      quantity: Number(raw.quantity),
      unitValue: Number(raw.unitValue),
      notes: raw.notes?.trim() || undefined
    };

    this.savingTransaction.set(true);
    const action$ = isEntry
      ? this.transactionService.createInflow(payload)
      : this.transactionService.createOutflow(payload);

    action$.subscribe({
      next: () => {
        this.savingTransaction.set(false);
        this.transactionDialogVisible.set(false);

        this.notify.success(
          isEntry
            ? `Entrada de ${payload.quantity} unidade(s) confirmada com sucesso!`
            : `Saída de ${payload.quantity} unidade(s) confirmada com sucesso!`,
          isEntry ? 'Entrada Registrada' : 'Saída Registrada'
        );

        this.loadData(this.currentPage(), this.pageSize(), true);

        // Atualiza inventário em cache para o próximo uso no modal
        this.inventoryService.findAll().subscribe({
          next: (invs) => this.inventoryItems.set(toInventoryItemViewList(invs || []))
        });
      },
      error: (err) => {
        this.savingTransaction.set(false);
        console.error('Erro ao registrar movimentação:', err);
        this.currentError.set(err);
        this.errorFallbackMessage.set('Não foi possível registrar a movimentação. Verifique se há saldo disponível ou se os valores são válidos.');
        this.errorDialogVisible.set(true);
      }
    });
  }
}
